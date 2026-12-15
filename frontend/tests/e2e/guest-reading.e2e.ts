import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { fullReading, guestResponse, previewReading, verifiedAuth } from './guestReading.fixture'
import { legalDocumentsResponse } from '../fixtures/legalDocuments'

async function mockApi(context: BrowserContext, introAvailable = true) {
  const calls = { create: 0, unlock: 0, get: 0 }
  await context.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (!path.startsWith('/api/')) return route.fallback()
    let body: unknown = {}
    switch (path) {
      case '/api/public/config': body = { supportEmail: '', paymentsEnabled: false }; break
      case '/api/public/legal-documents': body = legalDocumentsResponse; break
      case '/api/auth/register':
        expect(route.request().postDataJSON()).toMatchObject({
          guestReadingTicket: 'qa-encrypted-ticket', personalDataConsentAccepted: true,
          optionalConsents: { personalization: false, marketing: false, analytics: false },
        })
        expect(route.request().postData()).not.toContain(previewReading.question)
        await route.fulfill({ status: 202, json: { userId: '00000000-0000-0000-0000-000000000000', email: 'qa@example.com', verificationRequired: true } })
        return
      case '/api/readings/guest':
        calls.create++
        expect(route.request().postDataJSON()).toMatchObject({ spreadType: 3, question: previewReading.question })
        body = guestResponse()
        break
      case '/api/readings/guest/preview': body = previewReading; break
      case '/api/readings/guest/unlock':
        expect(route.request().headers().authorization).toBe('Bearer qa-verified-session')
        calls.unlock++
        body = fullReading
        break
      case `/api/readings/${fullReading.id}`:
        expect(route.request().headers().authorization).toBe('Bearer qa-verified-session')
        calls.get++
        body = fullReading
        break
      case '/api/auth/verify-email':
      case '/api/auth/login': body = verifiedAuth; break
      case '/api/announcements/unread': body = []; break
      case '/api/subscription/status': {
        const unused = introAvailable && calls.unlock === 0
        body = { isActive: false, canCreateIntroReading: unused, canCreateFreeReading: unused, freeReadingsUsedToday: unused ? 0 : 1, freeReadingsDailyLimit: 1 }
        break
      }
      default:
        await route.fulfill({ status: 404, json: { message: 'Unexpected test request' } })
        return
    }
    await route.fulfill({ json: body })
  })
  return calls
}

async function openGuestCard(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Открой свой расклад' })).toBeVisible()
  const necessary = page.getByTestId('accept-necessary')
  if (await necessary.isVisible()) await necessary.click()
  await expect(page.getByRole('textbox')).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Открыть 3 карты бесплатно' })).toBeDisabled()
  await page.getByRole('textbox', { name: 'Твой вопрос', exact: true }).fill(previewReading.question)
  await page.getByRole('button', { name: 'Открыть 3 карты бесплатно' }).click()
  await expect(page).toHaveURL(/\/result$/, { timeout: 15000 })
  await expect(page.getByTestId('guest-unlock')).toBeVisible({ timeout: 10000 })
}

test('guest preview with their own question survives reload and email verification in a new tab', async ({ page, context }, testInfo) => {
  test.setTimeout(60000)
  const calls = await mockApi(context)
  await openGuestCard(page)
  await expect(page.locator('.card-entry')).toHaveCount(3)
  await expect(page.getByRole('img', { name: 'Солнце' })).toBeVisible()
  await expect(page.locator('.prose-mystic')).not.toContainText('Следующий шаг')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByTestId('guest-unlock').scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('guest-preview.png') })

  await page.reload()
  await expect(page.getByTestId('guest-unlock')).toBeVisible({ timeout: 10000 })
  expect(calls.create).toBe(1)
  const persisted = await page.evaluate(() => localStorage.getItem('fv_guest_reading_v1'))
  expect(persisted).toContain('qa-encrypted-ticket')
  expect(persisted).not.toContain(previewReading.question)

  await page.getByRole('link', { name: 'Зарегистрироваться и дочитать' }).click()
  await expect(page.getByRole('heading', { name: 'Регистрация', exact: true })).toBeVisible()
  await expect(page.getByTestId('auth-continue-reading')).toContainText('дочитать толкование бесплатно')
  await page.getByRole('textbox', { name: 'Электронная почта' }).fill('qa@example.com')
  await page.getByLabel('Пароль', { exact: true }).fill('test-password123')
  await page.getByTestId('personal-data-consent-acceptance').check()
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Проверь почту' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('qa@example.com')
  await expect(page.getByText('Если адрес уже подтверждён, просто войди.')).toBeVisible()
  const emailTab = await context.newPage()
  await emailTab.goto('/verify-email#token=qa-email-token')
  await expect(emailTab).toHaveURL(/\/result$/, { timeout: 10000 })
  await expect(emailTab.getByRole('heading', { name: 'Следующий шаг' })).toBeVisible({ timeout: 15000 })
  await expect(emailTab.getByTestId('guest-unlock')).toHaveCount(0)
  await expect(emailTab.getByRole('img', { name: 'Солнце' })).toBeVisible()
  await expect(emailTab.getByTestId('guest-opened')).toContainText('Полное толкование открыто')
  await expect(page).toHaveURL(/\/result$/, { timeout: 10000 })
  await expect(page.getByRole('heading', { name: 'Следующий шаг' })).toBeVisible({ timeout: 15000 })
  await expect(page.locator('.prose-mystic')).toContainText('где хочется больше поддержки?', { timeout: 15000 })
  await expect(page.getByTestId('guest-unlock')).toHaveCount(0)
  await expect(page.getByTestId('guest-opened')).toBeVisible()
  const reference = await page.evaluate(() => localStorage.getItem('fv_guest_reading_unlocked_v1'))
  expect(reference).toContain(fullReading.id)
  expect(reference).toContain(verifiedAuth.userId)
  expect(reference).not.toContain(fullReading.question)
  expect(reference).not.toContain('Следующий шаг')

  await page.reload()
  await expect(page).toHaveURL(/\/result$/)
  await expect(page.getByRole('heading', { name: 'Следующий шаг' })).toBeVisible({ timeout: 15000 })
  await expect(page.locator('.prose-mystic')).toContainText('где хочется больше поддержки?', { timeout: 15000 })
  await expect(page.getByTestId('guest-unlock')).toHaveCount(0)
  await emailTab.reload()
  await expect(emailTab).toHaveURL(/\/result$/)
  await expect(emailTab.getByRole('heading', { name: 'Следующий шаг' })).toBeVisible({ timeout: 15000 })
  await expect(emailTab.locator('.prose-mystic')).toContainText('где хочется больше поддержки?', { timeout: 15000 })
  await expect(emailTab.getByTestId('guest-unlock')).toHaveCount(0)
  await expect.poll(() => page.locator('.card-entry img').evaluateAll(images => images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true)
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await page.screenshot({ path: testInfo.outputPath('full-result-after-verification.png'), fullPage: true })
  expect(calls.create).toBe(1)
  expect(calls.unlock).toBeGreaterThanOrEqual(1)
  expect(calls.get).toBeGreaterThanOrEqual(2)
})

test('a verification link in a clean browser resumes the original reading without a second question', async ({ page, context }) => {
  const calls = await mockApi(context)
  await context.route('**/api/auth/verify-email', route => route.fulfill({ json: {
    ...verifiedAuth,
    guestReading: { ticket: 'reissued-ticket', expiresAt: new Date(Date.now() + 60_000).toISOString() },
  } }))
  const ticket = page.waitForRequest(r => r.url().endsWith('/api/readings/guest/unlock'))
  await page.goto('/verify-email#token=qa-inbox')
  await expect(page.getByTestId('guest-opened')).toBeVisible()
  expect((await ticket).postDataJSON()).toMatchObject({ ticket: 'reissued-ticket' })
  await expect(page.locator('.reading-question')).toContainText(previewReading.question)
  await expect(page.locator('.card-entry')).toHaveCount(3)
  await expect(page.getByRole('heading', { name: 'Следующий шаг' })).toBeVisible()
  await expect(page).toHaveURL(/\/result$/)
  expect(calls.create).toBe(0)
  expect(calls.unlock).toBe(1)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(previewReading.question)
  await page.reload()
  await expect(page.getByTestId('guest-opened')).toBeVisible()
  expect(calls.unlock).toBe(1)
  expect(calls.get).toBe(1)
})

test('a verification network failure is retryable without exposing the token, and an old link keeps the active session', async ({ page, context }) => {
  const calls = await mockApi(context)
  let attempts = 0
  await context.route('**/api/auth/verify-email', route => {
    attempts++
    expect(route.request().headers().authorization).toBeUndefined()
    if (attempts === 1) return route.abort('failed')
    if (attempts === 2) return route.fulfill({ json: {
      ...verifiedAuth,
      guestReading: { ticket: 'reissued-ticket', expiresAt: new Date(Date.now() + 60_000).toISOString() },
    } })
    return route.fulfill({ status: 401, json: { error: 'unauthorized', message: 'Verification token has expired' } })
  })
  await page.goto('/verify-email#token=qa-inbox')
  const retry = page.getByRole('button', { name: 'Повторить подтверждение' })
  await expect(retry).toBeVisible()
  await expect(page).toHaveURL(/\/verify-email$/)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('qa-inbox')
  await retry.click()
  await expect(page.getByTestId('guest-opened')).toBeVisible()
  await page.goto('/verify-email#token=expired')
  await expect(page.getByText('Эта ссылка уже использована или устарела.')).toBeVisible()
  await expect(retry).toHaveCount(0)
  await page.getByRole('link', { name: 'Вернуться к раскладу', exact: true }).click()
  await expect(page.getByTestId('guest-opened')).toBeVisible()
  expect(attempts).toBe(3)
  expect(calls).toEqual({ create: 0, unlock: 1, get: 1 })
})

test('an unlocked guest reference cannot restore the result for a different account', async ({ page, context }) => {
  const calls = await mockApi(context)
  await page.goto('/')
  await page.evaluate(({ readingId, ownerUserId }) => {
    localStorage.setItem('fv_guest_reading_unlocked_v1', JSON.stringify({ readingId, ownerUserId, expiresAt: new Date(Date.now() + 86_400_000).toISOString() }))
    localStorage.setItem('fv_token', 'other-session')
    localStorage.setItem('fv_user_id', 'other-user')
  }, { readingId: fullReading.id, ownerUserId: verifiedAuth.userId })
  await page.goto('/result')
  await expect(page).toHaveURL(/\/result$/)
  await expect(page.getByTestId('recover-reading-history')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Следующий шаг' })).toHaveCount(0)
  expect(calls.get).toBe(0)
  expect(calls.unlock).toBe(0)
})

test('an already verified legacy registration tab offers history when the old guest ticket is gone', async ({ page, context }) => {
  const calls = await mockApi(context)
  await page.goto('/')
  await page.evaluate(({ accessToken, userId }) => {
    localStorage.setItem('fv_user_id', userId)
    localStorage.setItem('fv_token', accessToken)
  }, verifiedAuth)
  await page.goto('/auth?mode=register&redirect=/result')
  await expect(page).toHaveURL(/\/result$/)
  await expect(page.getByText('Открой сохранённый расклад в истории.')).toBeVisible()
  await expect(page.getByTestId('recover-reading-history')).toHaveAttribute('href', '/history')
  expect(calls.get).toBe(0)
  expect(calls.unlock).toBe(0)
})

test('an existing account with its first reading unused can log in to unlock the same reading', async ({ page, context }) => {
  const calls = await mockApi(context)
  await openGuestCard(page)
  await page.getByRole('link', { name: 'Уже есть аккаунт? Войти' }).click()
  await page.getByRole('textbox', { name: 'Электронная почта' }).fill('qa@example.com')
  await page.getByLabel('Пароль', { exact: true }).fill('test-password123')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/result$/)
  await expect(page.getByRole('heading', { name: 'Следующий шаг' })).toBeVisible({ timeout: 15000 })
  expect(calls.create).toBe(1)
  expect(calls.unlock).toBe(1)
})

test('an experienced free account keeps the preview when unlock needs paid access', async ({ page, context }) => {
  await mockApi(context, false)
  await context.route('**/api/readings/guest/unlock', route => route.fulfill({
    status: 402, json: { message: 'Первый бесплатный расклад уже использован.' },
  }))
  await openGuestCard(page)
  await page.getByRole('link', { name: 'Уже есть аккаунт? Войти' }).click()
  await page.getByRole('textbox', { name: 'Электронная почта' }).fill('qa@example.com')
  await page.getByLabel('Пароль', { exact: true }).fill('test-password123')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/result$/)
  await expect(page.locator('.card-entry')).toHaveCount(3)
  await expect(page.getByRole('alert')).toContainText('уже использован')
  await expect(page.getByRole('button', { name: 'Открыть полное толкование' })).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.card-entry')).toHaveCount(3)
  await page.getByRole('button', { name: 'Перейти к карте дня' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('.spread-option').first()).toHaveClass(/active/)
})

test('registration opens at the top after scrolling down the guest result', async ({ page, context }, testInfo) => {
  await mockApi(context)
  await openGuestCard(page)
  const registerLink = page.getByRole('link', { name: 'Зарегистрироваться и дочитать' })
  await registerLink.scrollIntoViewIfNeeded()
  await expect.poll(() => page.evaluate(() => window.scrollY + document.body.scrollTop)).toBeGreaterThan(100)
  await page.screenshot({ path: testInfo.outputPath('scrolled-guest-result.png') })

  await registerLink.click()
  await expect(page).toHaveURL(/\/auth\?mode=register&redirect=/)
  const heading = page.getByRole('heading', { name: 'Регистрация', exact: true })
  await expect(heading).toBeInViewport()
  await expect.poll(() => heading.evaluate(element => {
    const bounds = element.getBoundingClientRect()
    return bounds.top >= 0 && bounds.bottom <= window.innerHeight
  })).toBe(true)
  await expect.poll(() => page.evaluate(() => ({
    rootScroller: document.scrollingElement === document.documentElement,
    windowTop: window.scrollY,
    bodyTop: document.body.scrollTop,
    noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth,
  }))).toEqual({ rootScroller: true, windowTop: 0, bodyTop: 0, noHorizontalOverflow: true })
  await page.screenshot({ path: testInfo.outputPath('registration-at-top.png') })
})

test('guest API errors return to a usable home instead of authentication', async ({ page, context }) => {
  const calls = await mockApi(context)
  let attempts = 0
  await context.route('**/api/readings/guest', route => {
    attempts++
    return attempts === 1
      ? route.fulfill({ status: 429, json: { message: 'Слишком много запросов. Повторите позже.' } })
      : route.fallback()
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Открой свой расклад' })).toBeVisible()
  const necessary = page.getByTestId('accept-necessary')
  if (await necessary.isVisible()) await necessary.click()
  await page.getByRole('textbox', { name: 'Твой вопрос', exact: true }).fill(previewReading.question)
  await page.getByRole('button', { name: 'Открыть 3 карты бесплатно' }).click()
  await expect(page.getByTestId('question-validation')).toContainText('Слишком много запросов')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('button', { name: 'Открыть 3 карты бесплатно' })).toBeEnabled()
  await expect(page.getByRole('textbox', { name: 'Твой вопрос', exact: true })).toHaveValue(previewReading.question)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(previewReading.question)
  expect(calls.create).toBe(0)
  await page.getByRole('button', { name: 'Открыть 3 карты бесплатно' }).click()
  await expect(page.getByTestId('guest-unlock')).toBeVisible({ timeout: 10000 })
  expect(calls.create).toBe(1)
})
