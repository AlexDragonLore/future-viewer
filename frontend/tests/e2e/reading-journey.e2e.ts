import { expect, test, type Page } from '@playwright/test'
import { fullReading, guestResponse, previewReading, verifiedAuth } from './guestReading.fixture'
import { legalDocumentsResponse } from '../fixtures/legalDocuments'

test.use({ deviceScaleFactor: 1 })

const publicConfig = {
  supportEmail: 'support@example.com', paymentsEnabled: true,
  paymentProducts: [
    { tariffCode: 'pro-7d', amount: 99, currency: 'RUB', accessDays: 7 },
    { tariffCode: 'pro-30d', amount: 299, currency: 'RUB', accessDays: 30 },
  ],
}

async function setup(page: Page, options: { signedIn?: boolean, active?: boolean, ticket?: boolean } = {}) {
  const calls = { guest: 0, unlock: [] as string[], stream: 0, payments: 0 }
  const today = new Date()
  const date = (offset: number) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offset)).toISOString()
  if (options.signedIn) {
    await page.addInitScript(({ session, ticket }) => {
      localStorage.setItem('fv_token', session.accessToken)
      localStorage.setItem('fv_email', session.email)
      localStorage.setItem('fv_user_id', session.userId)
      if (ticket) localStorage.setItem('fv_guest_reading_v1', JSON.stringify({
        ticket: 'mock-reading-ticket', expiresAt: new Date(Date.now() + 86400000).toISOString(),
      }))
    }, { session: verifiedAuth, ticket: options.ticket })
  }

  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort()
    if (!url.pathname.startsWith('/api/')) return route.continue()
    const json = (body: unknown, status = 200) => route.fulfill({ json: body, status })
    switch (url.pathname) {
      case '/api/public/config': return json(publicConfig)
      case '/api/public/legal-documents': return json(legalDocumentsResponse)
      case '/api/announcements/unread': return json([])
      case '/api/subscription/status': return json({
        isActive: Boolean(options.active), freeReadingsDailyLimit: 1, freeReadingsUsedToday: 1,
        canCreateIntroReading: false, canCreateFreeReading: Boolean(options.active), dailyResetAt: date(1),
        recentReadingDays: [0, -1, -3].map(offset => date(offset).slice(0, 10)),
      })
      case '/api/readings/guest': calls.guest++; return json(guestResponse())
      case '/api/readings/guest/preview': return json(previewReading)
      case '/api/readings/guest/unlock':
        calls.unlock.push(route.request().postDataJSON().ticket)
        return json(fullReading)
      case '/api/readings/validate-question': return json({ status: 'accepted', canContinue: true })
      case '/api/readings/history/summary':
      case '/api/readings/history/search': {
        const query = route.request().method() === 'POST' ? route.request().postDataJSON().query.toLowerCase() : ''
        const items = [fullReading, {
          ...fullReading, id: 'reading-2', cards: [fullReading.cards[0]], question: 'Что стоит учесть на этой неделе?',
          spreadName: 'Карта дня', spreadType: 1,
        }].filter(r => r.cards.some(c => c.cardName.toLowerCase().includes(query)))
          .map(({ cards, interpretation, ...row }) => ({ ...row, interpretationPreview: interpretation.slice(0, 240) }))
        return json({ items, page: 1, total: items.length, pageSize: 20 })
      }
      case `/api/readings/${fullReading.id}`: return json(fullReading)
      case '/api/payments/subscribe': calls.payments++; return json({ message: 'No checkout in tests' }, 503)
      case '/api/readings/stream': {
        calls.stream++
        const request = route.request().postDataJSON()
        const reading = {
          ...fullReading, question: request.question, spreadType: 10, spreadName: 'Кельтский крест', interpretation: null,
          cards: Array.from({ length: 10 }, (_, i) => ({
            ...fullReading.cards[i % 3], position: i, positionName: 'Позиция ' + (i + 1), isReversed: i === 1,
          })),
        }
        const events = [{ type: 'cards', reading }, { type: 'chunk', delta: fullReading.interpretation }, { type: 'done' }]
        return route.fulfill({ body: events.map(line => JSON.stringify(line)).join('\n'), contentType: 'application/x-ndjson' })
      }
      default: return json({ message: 'Unexpected test request' }, 404)
    }
  })
  return calls
}

const question = (page: Page) => page.getByRole('textbox', { name: 'Твой вопрос', exact: true })
const start = (page: Page) => page.getByRole('button', { name: 'Открыть 3 карты бесплатно' })
const noOverflow = async (page: Page) => {
  const overflow = await page.locator('header a, header button, main, main textarea, main button, main a, .cookie-panel, footer a').evaluateAll(nodes =>
    nodes.filter(node => {
      const r = node.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && (r.left < -1 || r.right > innerWidth + 1)
    }).map(node => node.className))
  expect(overflow).toEqual([])
}

test('first question and action fit before the cookie choice on common screens', async ({ page }, testInfo) => {
  await setup(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.getByTestId('guest-paid-offer')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const screens = testInfo.project.name.includes('mobile')
    ? [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [768, 1024]]
    : [[861, 768], [1024, 768], [1152, 720], [1280, 720], [1440, 900]]
  for (const [width, height] of screens) {
    await page.setViewportSize({ width, height })
    await expect(page.getByTestId('accept-necessary')).toBeVisible()
    await expect(question(page)).toBeInViewport({ ratio: 1 })
    await noOverflow(page)
    const box = (await start(page).boundingBox())!
    await page.screenshot({ path: testInfo.outputPath('home-' + width + '.png') })
    expect.soft(box.y + box.height, 'CTA bottom for ' + width + 'px').toBeLessThanOrEqual(height)
    const cookie = (await page.getByTestId('cookie-preferences').boundingBox())!
    expect(box.y + box.height).toBeLessThan(cookie.y)
  }
})

test('demonstration costs no reading and prompt changes preserve a handwritten question', async ({ page }) => {
  const calls = await setup(page)
  await page.goto('/')
  await page.getByTestId('accept-necessary').click()
  await page.getByRole('button', { name: 'Пример расклада' }).click()
  const demo = page.getByRole('dialog', { name: 'Как начать свой проект?' })
  await expect(demo.getByRole('listitem')).toHaveCount(3)
  await demo.getByRole('button', { name: 'Задать свой вопрос' }).click()
  await expect(question(page)).toBeFocused()
  await expect(question(page)).toHaveValue('')
  await question(page).fill(previewReading.question)
  await page.getByRole('button', { name: 'Выбор' }).click()
  await expect(question(page)).toHaveValue(previewReading.question)
  await page.getByRole('button', { name: 'Отмена' }).click()
  await page.getByRole('button', { name: 'Работа' }).click()
  await page.getByRole('button', { name: 'Заменить вопрос' }).click()
  await expect(question(page)).toHaveValue(/следующий шаг в работе/)
  expect(calls.guest).toBe(0)
  expect(calls.payments).toBe(0)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(previewReading.question)
})

test('skipping a slow deal neither repeats the request nor unlocks card meanings', async ({ page }) => {
  const calls = await setup(page)
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/readings/guest', async route => { await gate; await route.fallback() })
  await page.goto('/')
  await question(page).fill(previewReading.question)
  await start(page).click()
  await page.getByRole('button', { name: 'Пропустить анимацию' }).click()
  await expect(page.getByText('Готовлю толкование…')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Пропустить анимацию' })).toHaveCount(0)
  release()
  await expect(page.getByTestId('guest-unlock')).toBeVisible()
  expect(calls.guest).toBe(1)
  await page.locator('.card-entry').first().click()
  const dialog = page.getByRole('dialog', { name: 'Солнце' })
  await expect(dialog).toBeVisible()
  await expect(dialog).not.toContainText(fullReading.cards[0].meaning)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('dialog', { name: 'Звезда' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.card-entry').first()).toBeFocused()
})

test('guest continuation opens once and provides a private calendar event', async ({ page }, testInfo) => {
  const calls = await setup(page, { signedIn: true, ticket: true })
  await page.goto('/result?utm_campaign=private-qa')
  await page.getByTestId('accept-necessary').click()
  await expect(page.getByTestId('guest-opened')).toBeVisible()
  expect(calls.unlock).toEqual(['mock-reading-ticket'])
  await expect(page.getByTestId('reading-week').locator('time')).toHaveCount(7)
  await expect(page.getByTestId('reading-week').locator('.active')).toHaveCount(3)
  await page.getByText('Добавить в календарь').click()
  const link = page.getByRole('link', { name: 'Скачать событие (.ics)' })
  await expect(link).toHaveAttribute('download', 'card-of-the-day.ics')
  const calendar = decodeURIComponent((await link.getAttribute('href'))!)
  expect(calendar).toContain('CLASS:PRIVATE')
  expect(calendar).toContain('URL:' + new URL(page.url()).origin + '/\r\n')
  expect(calendar).not.toMatch(/RRULE|private-qa|mock-reading-ticket|qa-user|example.com|BEGIN:VALARM/)
  expect(calendar).not.toContain(previewReading.question)
  await noOverflow(page)
  await page.screenshot({ path: testInfo.outputPath('next-day.png'), fullPage: true })
  expect(calls.payments).toBe(0)
})

test('archive search and revisiting a question never auto-submit or auto-purchase', async ({ page }, testInfo) => {
  const calls = await setup(page, { signedIn: true })
  const copied: string[] = []
  await page.exposeFunction('testCopy', (text: string) => copied.push(text))
  await page.addInitScript(() => {
    // Keep the operating system clipboard untouched.
    const stub = (window as Window & { testCopy?: (text: string) => Promise<void> }).testCopy
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: stub } })
  })
  await page.goto('/history')
  await page.getByTestId('accept-necessary').click()
  await expect(page.locator('.history-item')).toHaveCount(2)
  await page.getByRole('searchbox').fill(' ЗВЕЗДА ')
  await expect(page.locator('.history-item')).toHaveCount(1)
  await page.getByText('Читать расклад').click()
  await page.getByRole('button', { name: 'Вернуться к вопросу' }).click()
  await expect(page.getByRole('textbox', { name: 'Вопрос', exact: true })).toHaveValue(previewReading.question)
  await expect(page.locator('.spread-option.active')).toContainText('Три карты')
  await expect(page.locator('.subscription-banner')).toContainText('Открой все расклады')
  await page.getByTestId('payment-offer-acceptance').check()
  await page.getByTestId('tariff-pro-30d').check()
  await expect(page.getByTestId('payment-offer-acceptance')).not.toBeChecked()
  await expect(page.locator('.subscription-banner')).toContainText('Безлимитные расклады')
  await noOverflow(page)
  await page.screenshot({ path: testInfo.outputPath('revisit.png'), fullPage: true })
  expect(copied).toEqual([])
  await page.getByRole('button', { name: 'Скопировать вопрос' }).click()
  await expect(page.getByText('Вопрос скопирован.', { exact: false })).toBeVisible()
  expect(copied).toEqual([previewReading.question])
  await noOverflow(page)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(previewReading.question)
  expect(calls.stream).toBe(0)
  expect(calls.payments).toBe(0)
})

test('an answer received in one burst during the deal still unfolds on the result page', async ({ page }) => {
  const calls = await setup(page, { signedIn: true, active: true })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByTestId('accept-necessary').click()
  await page.getByRole('button', { name: /Кельтский крест/ }).click()
  await page.getByRole('textbox', { name: 'Вопрос', exact: true }).fill(previewReading.question)
  await page.getByRole('button', { name: 'Начать расклад' }).click()
  const prose = page.locator('.prose-mystic')
  await expect(prose).toContainText('Твой расклад', { timeout: 12000 })
  const first = await prose.innerText()
  expect(first).not.toContain('Следующий шаг')
  await expect(prose).toContainText('радость')
  const middle = await prose.innerText()
  expect(middle.length).toBeGreaterThan(first.length)
  expect(middle).not.toContain('больше поддержки?')
  await expect(prose).toContainText('больше поддержки?', { timeout: 8000 })
  await expect(prose.locator('h2')).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Показать сразу' })).toHaveCount(0)
  await noOverflow(page)
  expect(calls.stream).toBe(1)
  expect(calls.payments).toBe(0)
})

test('fresh guest text can be revealed immediately without unlocking the rest or replaying it on return', async ({ page }) => {
  const calls = await setup(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByTestId('accept-necessary').click()
  await question(page).fill(previewReading.question)
  await start(page).click()
  await page.getByRole('button', { name: 'Пропустить анимацию' }).click()
  const prose = page.locator('.prose-mystic')
  await expect(prose).toContainText('Твой расклад')
  expect(await prose.innerText()).not.toContain('людям рядом…')
  await expect(page.getByTestId('guest-unlock')).toHaveCount(0)
  const skip = page.getByRole('button', { name: 'Показать сразу' })
  await skip.click()
  await expect(prose).toContainText('людям рядом…', { timeout: 500 })
  await expect(prose).not.toContainText('Следующий шаг')
  await expect(page.getByTestId('guest-unlock')).toBeVisible()
  await page.getByRole('link', { name: 'Зарегистрироваться и дочитать' }).click()
  await expect(page).toHaveURL(/\/auth\?/)
  await page.goBack()
  await expect(page).toHaveURL(/\/result$/)
  await expect(prose).toContainText('людям рядом…', { timeout: 1000 })
  await expect(skip).toHaveCount(0)
  expect(calls.guest).toBe(1)
  expect(calls.unlock).toEqual([])
})

test('enabling reduced motion while the answer appears reveals it without another reading', async ({ page }) => {
  const calls = await setup(page, { signedIn: true, active: true })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByTestId('accept-necessary').click()
  await page.getByRole('button', { name: /Кельтский крест/ }).click()
  await page.getByRole('textbox', { name: 'Вопрос', exact: true }).fill('Как начать длинный проект?')
  await page.getByRole('button', { name: 'Начать расклад' }).click()
  await page.getByRole('button', { name: 'Пропустить анимацию' }).click()
  const prose = page.locator('.prose-mystic')
  await expect(prose).toContainText('Твой расклад')
  expect(await prose.innerText()).not.toContain('больше поддержки?')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(prose).toContainText('больше поддержки?', { timeout: 500 })
  await expect(page.getByTestId('show-immediately')).toHaveCount(0)
  await expect(page.locator('.arriving-word, .caret')).toHaveCount(0)
  expect(calls.stream).toBe(1)
})

test('ten positions fit during the actual deal and remain keyboard accessible on the result', async ({ page }, testInfo) => {
  const calls = await setup(page, { signedIn: true, active: true })
  const mobile = testInfo.project.name.includes('mobile')
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1280, height: 720 })
  await page.goto('/')
  await page.getByTestId('accept-necessary').click()
  await page.getByRole('button', { name: /Кельтский крест/ }).click()
  await page.getByRole('textbox', { name: 'Вопрос', exact: true }).fill('Что поможет мне подготовиться к новому проекту?')
  await page.getByRole('button', { name: 'Начать расклад' }).click()
  await expect(page.getByText('Открываю карты…')).toBeVisible({ timeout: 10000 })
  const positions = await page.locator('.card-slot').evaluateAll(nodes => nodes.map(node => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return { x, y, width, height }
  }))
  expect(positions).toHaveLength(10)
  const bounds = (await page.locator('.reading-controls').boundingBox())!
  for (const [i, a] of positions.entries()) {
    expect(a.x).toBeGreaterThanOrEqual(0)
    expect(a.x + a.width).toBeLessThanOrEqual(mobile ? 320 : 1280)
    expect(a.y + a.height).toBeLessThanOrEqual(bounds.y)
    for (const b of positions.slice(i + 1)) {
      expect(Math.abs(a.x - b.x) >= a.width - 1 || Math.abs(a.y - b.y) >= a.height - 1).toBe(true)
    }
  }
  await page.screenshot({ path: testInfo.outputPath('deal.png') })
  await expect(page.getByRole('heading', { name: 'Расклад раскрыт' })).toBeVisible()
  await expect(page.locator('.card-entry')).toHaveCount(10)
  await noOverflow(page)
  await page.locator('.card-entry').nth(1).click()
  await expect(page.getByRole('dialog')).toContainText('Перевёрнутая')
  await expect(page.getByRole('dialog')).toContainText(fullReading.cards[1].meaning)
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('dialog')).toContainText(fullReading.cards[0].meaning)
  expect(calls.stream).toBe(1)
})

test('reading help keeps a handwritten draft in the same tab without starting a reading', async ({ page }, testInfo) => {
  const calls = await setup(page)
  await page.goto('/')
  await page.getByTestId('accept-necessary').click()
  await question(page).fill(previewReading.question)
  await page.getByRole('link', { name: 'Вопросы и ответы', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Как это работает' })).toBeVisible()
  await page.locator('summary').filter({ hasText: 'Как вернуться к раскладу' }).click()
  await expect(page.getByText('Гостевой расклад доступен 24 часа', { exact: false })).toBeVisible()
  await noOverflow(page)
  await page.screenshot({ path: testInfo.outputPath('help.png'), fullPage: true })
  await page.getByRole('link', { name: 'К вопросу' }).click()
  await expect(question(page)).toHaveValue(previewReading.question)
  await expect(page.getByText('Не указывай имена и личные данные')).toHaveCount(0)
  expect(calls.guest).toBe(0)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(previewReading.question)
})

test('Pro can accept a soft suggestion once, with contact details removed before both requests', async ({ page }, testInfo) => {
  const calls = await setup(page, { signedIn: true, active: true })
  const original = 'Как поговорить с test@example.org?'
  const prepared = 'Как поговорить с этим человеком?'
  let checks = 0
  await page.route('**/api/readings/validate-question', route => {
    checks++
    expect(route.request().postDataJSON().question).toBe(prepared)
    return route.fulfill({ json: {
      status: 'needs_rewrite', canContinue: true, requiresSubscription: false,
      suggestedQuestion: 'Как лучше подготовиться к этому разговору?',
    } })
  })
  const stream = page.waitForRequest(r => r.url().endsWith('/api/readings/stream'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByTestId('accept-necessary').click()
  await page.getByRole('button', { name: /Кельтский крест/ }).click()
  await page.getByRole('textbox', { name: 'Вопрос', exact: true }).fill(original)
  await expect(page.locator('.pro-preview')).toContainText(prepared)
  await page.getByRole('button', { name: 'Начать расклад' }).click()
  await expect(page.getByTestId('continue-with-warning')).toBeVisible()
  await noOverflow(page)
  await page.screenshot({ path: testInfo.outputPath('pro-suggestion.png'), fullPage: true })
  await page.getByRole('button', { name: 'Продолжить с Pro' }).click()
  expect((await stream).postDataJSON()).toMatchObject({ question: prepared, questionWarningAcknowledged: true })
  await expect(page.getByRole('heading', { name: 'Расклад раскрыт' })).toBeVisible()
  expect(checks).toBe(1)
  expect(calls.stream).toBe(1)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('test@example.org')
})

test('changing to reduced motion stops the ceremony and waits for the same guest reading', async ({ page }) => {
  const calls = await setup(page)
  let release!: () => void
  const pause = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/readings/guest', async route => {
    await pause
    await route.fallback()
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByTestId('accept-necessary').click()
  await question(page).fill(previewReading.question)
  await start(page).click()
  await expect(page.locator('.reading-sky')).toBeVisible()
  await expect(page.locator('.card-slot')).toHaveCount(3)
  await expect(page.locator('.card-front:visible')).toHaveCount(0)
  await expect(page.locator('.card-back:visible')).toHaveCount(3)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByRole('button', { name: 'Пропустить анимацию' })).toHaveCount(0)
  await expect(page.locator('.reading-sky, .card-slot')).toHaveCount(0)
  await expect(page.getByText('Готовлю толкование…')).toBeVisible()
  release()
  await expect(page.getByTestId('guest-unlock')).toBeVisible()
  expect(calls.guest).toBe(1)
})
