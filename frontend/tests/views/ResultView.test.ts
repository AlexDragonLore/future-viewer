import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory, type Router } from 'vue-router'
import { DeckType, SpreadType, SubscriptionStatusValue, type Reading } from '@/types'
import { useReadingStore } from '@/stores/useReadingStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePublicConfigStore } from '@/stores/usePublicConfigStore'
import { readingApi } from '@/api/readingApi'
import { safeMarkdown } from '@/utils/safeMarkdown'
vi.mock('@/utils/safeMarkdown', async importOriginal => {
  const actual = await importOriginal<typeof import('@/utils/safeMarkdown')>()
  return { ...actual, safeMarkdown: vi.fn(actual.safeMarkdown) }
})
import { clearUnlockedGuestReading, getUnlockedGuestReading, saveUnlockedGuestReading } from '@/utils/guestReading'

const createPayment = vi.fn()
vi.mock('@/api/paymentApi', () => ({ paymentApi: { createAccessPayment: (acceptance: unknown) => createPayment(acceptance) } }))
vi.mock('@/content/legal', () => ({
  legalDocumentVersions: { offer: 'offer-current' },
  loadLegalDocuments: vi.fn().mockResolvedValue(undefined),
  isApprovedProcessorUrl: () => false,
}))

import ResultView from '@/views/ResultView.vue'

const sample: Reading = {
  id: 'r1',
  spreadType: SpreadType.ThreeCard,
  spreadName: 'Three card',
  question: 'where to?',
  createdAt: '2026-04-14T12:00:00Z',
  cards: [
    {
      position: 0,
      positionName: 'Past',
      positionMeaning: 'origin',
      cardId: 1,
      cardName: 'The Fool',
      imagePath: '',
      isReversed: false,
      meaning: 'begin',
    },
  ],
  interpretation: 'The stars align.',
  deckType: DeckType.RWS,
}

async function mountResult(withReading: Reading | null, setup?: () => void): Promise<{ wrapper: ReturnType<typeof mount>; router: Router }> {
  setActivePinia(createPinia())
  const store = useReadingStore()
  store.current = withReading
  setup?.()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div>home</div>' } },
      { path: '/history', name: 'history', component: { template: '<div />' } },
      { path: '/result', name: 'result', component: ResultView },
      { path: '/auth', name: 'auth', component: { template: '<div>auth</div>' } },
      { path: '/legal/:document', component: { template: '<div>legal</div>' } },
    ],
  })
  router.push('/result')
  await router.isReady()
  const wrapper = mount(ResultView, { global: { plugins: [router] } })
  return { wrapper, router }
}

function enableFreeAccountCheckout() {
  const auth = useAuthStore()
  auth.token = 'qa-session'
  auth.userId = 'qa-user'
  auth.subscription = {
    status: SubscriptionStatusValue.None,
    expiresAt: null,
    isActive: false,
    freeReadingsUsedToday: 1,
    freeReadingsDailyLimit: 1,
    canCreateIntroReading: false, canCreateFreeReading: false,
  }
  const config = usePublicConfigStore()
  config.paymentsEnabled = true
  config.paymentProducts = [{ tariffCode: 'pro-45d', amount: 640, currency: 'RUB', accessDays: 45 }]
}

async function finishTyping() {
  await vi.advanceTimersByTimeAsync(5000)
  await flushPromises()
}

describe('ResultView', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    vi.mocked(safeMarkdown).mockClear()
    clearUnlockedGuestReading()
    createPayment.mockReset().mockResolvedValue({ paymentId: 'qa-order', confirmationUrl: '', status: 'pending' })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('redirects to home when no reading is present', async () => {
    const { router } = await mountResult(null)
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('guides an authenticated legacy result with no local reference to history', async () => {
    const getReading = vi.spyOn(readingApi, 'get')
    const { wrapper, router } = await mountResult(null, enableFreeAccountCheckout)
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('result')
    expect(wrapper.text()).toContain('Открой сохранённый расклад в истории')
    expect(wrapper.get('[data-testid="recover-reading-history"]').attributes('href')).toBe('/history')
    expect(getReading).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('Срок хранения расклада истёк')
  })

  it('renders reading header and question', async () => {
    const { wrapper } = await mountResult(sample)
    await flushPromises()
    expect(wrapper.text()).toContain('THREE CARD')
    expect(wrapper.text()).toContain('where to?')
    expect(wrapper.find('[data-testid="ai-disclaimer"]').exists()).toBe(true)
  })

  it('sanitizes executable HTML in the streamed AI interpretation', async () => {
    const { wrapper } = await mountResult({
      ...sample,
      interpretation: '<img src=x onerror="alert(1)"> [bad](javascript:alert(1))',
    })
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    const rendered = wrapper.get('.prose-mystic').html()
    expect(rendered).not.toContain('<img')
    expect(rendered).not.toContain('onerror')
    expect(rendered).not.toContain('javascript:')
  })

  it('shows an already-complete long interpretation immediately without animation frames', async () => {
    const interpretation = 'Готовый ответ. '.repeat(2000) + 'Последняя строка.'
    const { wrapper } = await mountResult({ ...sample, interpretation })
    expect(wrapper.get('.prose-mystic').text()).toBe(interpretation)
    expect(wrapper.find('.caret').exists()).toBe(false)
    expect(safeMarkdown).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(safeMarkdown).toHaveBeenCalledTimes(1)
  })

  it('bounds parsing during dense updates and finishes a buffered reply without a final jump', async () => {
    const { wrapper } = await mountResult({ ...sample, interpretation: null }, () => {
      useReadingStore().cardsReady = true
    })
    const store = useReadingStore()
    for (let index = 0; index < 100; index++) {
      store.streamingText += `Фрагмент ${index}. `
      await vi.advanceTimersByTimeAsync(10)
    }
    expect(vi.mocked(safeMarkdown).mock.calls.length).toBeLessThanOrEqual(9)
    expect(vi.mocked(safeMarkdown).mock.calls.length).toBeGreaterThan(0)
    expect(wrapper.get('.prose-mystic').text()).toContain('Фрагмент 0.')
    expect(wrapper.find('.caret').exists()).toBe(true)
    store.streamingText += 'ФИНАЛЬНЫЙ ФРАГМЕНТ <img src=x onerror=alert(1)> [bad](javascript:alert(1))'
    store.streamingDone = true
    await flushPromises()
    const prose = wrapper.get('.prose-mystic')
    const atDone = prose.text()
    expect(atDone).not.toContain('ФИНАЛЬНЫЙ ФРАГМЕНТ')
    await vi.advanceTimersByTimeAsync(350)
    expect(prose.text().length).toBeGreaterThan(atDone.length)
    expect(prose.text()).not.toContain('ФИНАЛЬНЫЙ ФРАГМЕНТ')
    await vi.advanceTimersByTimeAsync(12_000)
    expect(prose.text()).toContain('ФИНАЛЬНЫЙ ФРАГМЕНТ')
    expect(wrapper.find('.caret').exists()).toBe(false)
    expect(wrapper.get('.prose-mystic').html()).not.toMatch(/<img|onerror|javascript:/)
    const completedParses = vi.mocked(safeMarkdown).mock.calls.length
    await vi.advanceTimersByTimeAsync(500)
    expect(safeMarkdown).toHaveBeenCalledTimes(completedParses)
  })

  it('shows the first words before the network finishes and handles a late burst with safe formatting', async () => {
    const { wrapper } = await mountResult({ ...sample, interpretation: null }, () => {
      useReadingStore().cardsReady = true
    })
    const store = useReadingStore()
    const prose = wrapper.get('.prose-mystic')
    store.streamingText = '## Первая карта\n\n**Звезда** 🌟 подсказывает'
    await vi.advanceTimersByTimeAsync(240)
    expect(prose.text()).toContain('Первая карта')
    expect(prose.text()).not.toContain('**')
    await vi.advanceTimersByTimeAsync(900)
    expect(prose.get('strong').text()).toBe('Звезда')
    expect(prose.text()).toContain('🌟 подсказывает')
    expect(wrapper.find('[role="status"]').exists()).toBe(true)
    const first = prose.text()
    store.streamingText += ' начать с малого. <img src=x onerror=alert(1)> Не спеши и послушай себя. '.repeat(5) + 'Финал.'
    store.streamingDone = true
    await vi.advanceTimersByTimeAsync(200)
    expect(prose.text().startsWith(first)).toBe(true)
    expect(prose.text()).not.toContain('Финал.')
    expect(prose.html()).not.toMatch(/<img|onerror|�|\*\*/)
    await vi.advanceTimersByTimeAsync(6000)
    expect(prose.text()).toContain('Финал.')
    expect(prose.findAll('strong')).toHaveLength(1)
    expect(prose.html()).not.toMatch(/<img|onerror|�/)
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('waits briefly for words split across packets without flashing Markdown punctuation', async () => {
    const { wrapper } = await mountResult({ ...sample, interpretation: null }, () => {
      useReadingStore().cardsReady = true
    })
    const store = useReadingStore()
    const prose = wrapper.get('.prose-mystic')
    store.streamingText = 'Карта **Зве'
    await vi.advanceTimersByTimeAsync(140)
    expect(prose.text()).toBe('Карта')
    store.streamingText += 'зда** предлага'
    await vi.advanceTimersByTimeAsync(145)
    expect(prose.text()).toBe('Карта Звезда')
    expect(prose.get('strong').text()).toBe('Звезда')
    store.streamingText += 'ет заметить **маленький ша'
    await vi.advanceTimersByTimeAsync(500)
    expect(prose.text()).toContain('предлагает заметить')
    expect(prose.text()).not.toContain('**')
    store.streamingText += 'г** рядом с собой.'
    store.streamingDone = true
    await vi.advanceTimersByTimeAsync(1800)
    expect(prose.text()).toBe('Карта Звезда предлагает заметить маленький шаг рядом с собой.')
    expect(prose.findAll('strong').map(item => item.text())).toEqual(['Звезда', 'маленький шаг'])
    wrapper.unmount()
  })

  it('keeps the reveal of a very large burst bounded and parses the formatted snapshot once', async () => {
    const { wrapper } = await mountResult({ ...sample, interpretation: null }, () => {
      useReadingStore().cardsReady = true
    })
    const store = useReadingStore()
    const prose = wrapper.get('.prose-mystic')
    store.streamingText = 'Первый шаг. ' + 'Что для тебя важно? '.repeat(1000) + 'Последний шаг.'
    store.streamingDone = true
    await vi.advanceTimersByTimeAsync(400)
    expect(prose.text()).toContain('Первый шаг.')
    expect(prose.text()).not.toContain('Последний шаг.')
    await vi.advanceTimersByTimeAsync(14_000)
    expect(prose.text()).toBe(store.streamingText)
    expect(prose.find('span').exists()).toBe(false)
    expect(safeMarkdown).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('shows the available words on request, then keeps receiving without restarting the flow', async () => {
    const { wrapper } = await mountResult({ ...sample, interpretation: null }, () => {
      useReadingStore().cardsReady = true
      enableFreeAccountCheckout()
    })
    const store = useReadingStore()
    store.streamingText = 'Твой ориентир. '.repeat(40) + 'Последнее слово.'
    await vi.advanceTimersByTimeAsync(200)
    expect(wrapper.get('.prose-mystic').text()).not.toContain('Последнее слово.')
    await wrapper.get('[data-testid="show-immediately"]').trigger('click')
    expect(wrapper.get('.prose-mystic').text()).toBe(store.streamingText)
    expect(wrapper.find('[data-testid="result-paid-offer"]').exists()).toBe(false)
    store.streamingText += ' Ещё одна мысль. '.repeat(12) + 'Конец ответа.'
    store.streamingDone = true
    await flushPromises()
    expect(wrapper.get('.prose-mystic').text()).toBe(store.streamingText)
    expect(wrapper.find('[data-testid="show-immediately"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="result-paid-offer"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('does not keep playing partial text through an error or into another reading', async () => {
    const { wrapper } = await mountResult({ ...sample, interpretation: null }, () => {
      useReadingStore().cardsReady = true
    })
    const store = useReadingStore()
    store.streamingText = 'Фрагмент ответа. '.repeat(30) + 'Обрыв.'
    await vi.advanceTimersByTimeAsync(150)
    expect(wrapper.get('.prose-mystic').text()).not.toContain('Обрыв.')
    store.error = 'Сеть пропала'
    store.streamingDone = true
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Ответ получен не полностью')
    expect(wrapper.get('.prose-mystic').text()).toBe(store.streamingText)
    store.reset()
    store.current = { ...sample, id: 'r2', interpretation: 'Другой ответ.' }
    await vi.advanceTimersByTimeAsync(5000)
    expect(wrapper.get('.prose-mystic').text()).toBe('Другой ответ.')
    wrapper.unmount()
  })

  it('shows NDJSON from an open HTTP response before done, including UTF-8 split between reads', async () => {
    const { wrapper } = await mountResult(null, enableFreeAccountCheckout)
    const store = useReadingStore()
    vi.spyOn(useAuthStore(), 'refreshSubscription').mockResolvedValue(undefined)
    let stream!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({ start(controller) { stream = controller } })
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body))
    const packet = (event: unknown) => new TextEncoder().encode(JSON.stringify(event) + '\n')
    const { cardsPromise, donePromise } = store.createStream(sample.spreadType, sample.question)
    stream.enqueue(packet({ type: 'cards', reading: { ...sample, interpretation: null } }))
    await cardsPromise
    const start = packet({ type: 'chunk', delta: 'Первый ответ 🌟 уже здесь. ' })
    const cut = start.indexOf(0xf0) + 2
    stream.enqueue(start.slice(0, cut))
    stream.enqueue(start.slice(cut))
    await vi.advanceTimersByTimeAsync(900)
    const prose = wrapper.get('.prose-mystic')
    expect(prose.text()).toBe('Первый ответ 🌟 уже здесь.')
    expect(store.streamingDone).toBe(false)
    stream.enqueue(packet({ type: 'chunk', delta: 'Затем приходит ещё одна часть. '.repeat(10) + 'Последние слова.' }))
    stream.enqueue(packet({ type: 'done' }))
    stream.close()
    await donePromise
    expect(store.streamingDone).toBe(true)
    expect(prose.text()).not.toContain('Последние слова.')
    await vi.advanceTimersByTimeAsync(6000)
    expect(prose.text()).toBe(store.current!.interpretation)
    expect(fetch).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('clears the previous answer while the next stream has only cards', async () => {
    const { wrapper } = await mountResult(sample)
    const store = useReadingStore()
    const prose = wrapper.get('.prose-mystic')
    expect(prose.text()).toBe(sample.interpretation)
    store.current = { ...sample, id: 'r2', interpretation: null }
    store.cardsReady = true
    store.streamingDone = false
    await flushPromises()
    expect(prose.text()).toBe('')
    store.streamingText = 'Другая история. '.repeat(16)
    await vi.advanceTimersByTimeAsync(150)
    expect(prose.text()).toContain('Другая')
    expect(prose.text()).not.toContain(sample.interpretation)
    wrapper.unmount()
  })

  it('does not make the reader wait for background timers when leaving the tab', async () => {
    const { wrapper } = await mountResult({ ...sample, interpretation: null }, () => {
      useReadingStore().cardsReady = true
    })
    const store = useReadingStore()
    store.streamingText = 'Твой шаг. '.repeat(60) + 'Готово.'
    store.streamingDone = true
    await vi.advanceTimersByTimeAsync(150)
    expect(wrapper.get('.prose-mystic').text()).not.toContain('Готово.')
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(wrapper.get('.prose-mystic').text()).toBe(store.streamingText)
    expect(wrapper.find('[data-testid="show-immediately"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps following streamed interpretation while new text is typed', async () => {
    const scrollIntoView = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    })
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2400 })
    Object.defineProperty(document.body, 'scrollHeight', { configurable: true, value: 2400 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 })
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })

    const { wrapper } = await mountResult({ ...sample, interpretation: null })
    const tail = wrapper.get('.stream-tail').element
    const bounds = vi.spyOn(tail, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 320, 1, 1))
    const store = useReadingStore()
    store.current = { ...sample, interpretation: null }
    store.cardsReady = true
    store.streamingDone = false
    store.streamingText = 'Первая строка интерпретации. Вторая строка появляется ниже.'
    await flushPromises()
    await vi.advanceTimersByTimeAsync(180)
    expect(scrollIntoView).not.toHaveBeenCalled()
    bounds.mockReturnValue(new DOMRect(0, 750, 1, 1))
    await vi.advanceTimersByTimeAsync(1200)

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'end', inline: 'nearest', behavior: 'smooth' })
    expect(scrollTo).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not force-scroll when the user has scrolled away from the stream tail', async () => {
    const scrollIntoView = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    })
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 4200 })
    Object.defineProperty(document.body, 'scrollHeight', { configurable: true, value: 4200 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 })
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })

    await mountResult({ ...sample, interpretation: null })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(160)
    scrollIntoView.mockClear()
    scrollTo.mockClear()
    window.dispatchEvent(new WheelEvent('wheel'))
    window.dispatchEvent(new Event('scroll'))

    const store = useReadingStore()
    store.current = { ...sample, interpretation: null }
    store.cardsReady = true
    store.streamingDone = false
    store.streamingText = 'Новый фрагмент интерпретации.'
    await flushPromises()
    await vi.advanceTimersByTimeAsync(160)

    expect(scrollIntoView).not.toHaveBeenCalled()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('cancels pending Markdown and auto-scroll work when the result view is closed', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
    const { wrapper } = await mountResult({ ...sample, interpretation: null }, () => {
      useReadingStore().cardsReady = true
    })
    useReadingStore().streamingText = 'Pending stream text'
    await flushPromises()
    wrapper.unmount()
    vi.mocked(safeMarkdown).mockClear()
    scrollIntoView.mockClear()
    await vi.advanceTimersByTimeAsync(500)
    expect(safeMarkdown).not.toHaveBeenCalled()
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('clicking "новый расклад" resets store and navigates home', async () => {
    const { wrapper, router } = await mountResult(sample, () => {
      saveUnlockedGuestReading({ readingId: sample.id, ownerUserId: 'qa-user', expiresAt: new Date(Date.now() + 86_400_000).toISOString() })
    })
    await flushPromises()
    await wrapper.find('.glow-button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('home')
    expect(getUnlockedGuestReading('qa-user')).toBeNull()
  })

  it('ends a guest preview with a registration link back to this result', async () => {
    const { wrapper } = await mountResult({ ...sample, isPreview: true, interpretation: 'Первая половина…' })
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(wrapper.get('[data-testid="guest-unlock"]').text()).toContain('полное толкование этого расклада')
    expect(wrapper.get('a.guest-register').attributes('href')).toBe('/auth?mode=register&redirect=/result')
    expect(wrapper.text()).not.toContain('begin')
  })

  it('restores an owner’s full guest result from its saved reference after reload', async () => {
    const getReading = vi.spyOn(readingApi, 'get').mockResolvedValue(sample)
    const { wrapper, router } = await mountResult(null, () => {
      enableFreeAccountCheckout()
      saveUnlockedGuestReading({ readingId: sample.id, ownerUserId: 'qa-user', expiresAt: new Date(Date.now() + 86_400_000).toISOString() })
    })
    await flushPromises()
    expect(getReading).toHaveBeenCalledWith(sample.id)
    expect(router.currentRoute.value.path).toBe('/result')
    expect(wrapper.get('.prose-mystic').text()).toContain(sample.interpretation)
    expect(wrapper.get('[data-testid="guest-opened"]').text()).toBe('Полное толкование открыто')
    expect(wrapper.find('[data-testid="guest-unlock"]').exists()).toBe(false)
  })

  it('can retry a temporary GET failure with the owner reference after the guest ticket was cleared', async () => {
    const getReading = vi.spyOn(readingApi, 'get')
      .mockRejectedValueOnce(new Error('Сеть временно недоступна'))
      .mockResolvedValueOnce(sample)
    const { wrapper } = await mountResult(null, () => {
      enableFreeAccountCheckout()
      saveUnlockedGuestReading({ readingId: sample.id, ownerUserId: 'qa-user', expiresAt: new Date(Date.now() + 86_400_000).toISOString() })
    })
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe('Сеть временно недоступна')
    expect(wrapper.find('[data-testid="recover-reading-history"]').exists()).toBe(true)
    const retry = wrapper.findAll('button').find(button => button.text() === 'Попробовать ещё раз')!
    expect(retry.exists()).toBe(true)
    await retry.trigger('click')
    await finishTyping()
    expect(getReading).toHaveBeenCalledTimes(2)
    expect(wrapper.get('.prose-mystic').text()).toContain(sample.interpretation)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('shows the whole completed guest preview and registration CTA before animation frames run', async () => {
    const interpretation = 'Готовое гостевое толкование. '.repeat(40) + 'Последняя строка доступной половины…'
    const { wrapper } = await mountResult({ ...sample, isPreview: true, interpretation }, () => {
      const store = useReadingStore()
      store.cardsReady = true
      store.streamingDone = true
      store.streamingText = interpretation
    })

    expect(wrapper.get('.prose-mystic').text()).toBe(interpretation)
    expect(wrapper.find('.caret').exists()).toBe(false)
    expect(wrapper.get('[data-testid="guest-unlock"]').isVisible()).toBe(true)
    expect(wrapper.get('a.guest-register').attributes('href')).toBe('/auth?mode=register&redirect=/result')
    expect(wrapper.find('[data-testid="result-paid-offer"]').exists()).toBe(false)
  })

  it('offers the current server product only after the full text is visible and uses the existing consent-aware checkout', async () => {
    const { wrapper } = await mountResult(sample, enableFreeAccountCheckout)
    expect(wrapper.get('.prose-mystic').text()).toBe(sample.interpretation)
    const offer = wrapper.get('[data-testid="result-paid-offer"]')
    expect(offer.text()).toContain('640')
    expect(offer.text()).toContain('45 дней')
    expect(offer.text()).toContain('Все три формата для следующих раскладов')
    expect(offer.text()).toContain('Оплатить следующие расклады')
    expect(offer.get('button').attributes('disabled')).toBeDefined()
    expect(createPayment).not.toHaveBeenCalled()
    await offer.get('[data-testid="payment-offer-acceptance"]').setValue(true)
    await offer.get('button').trigger('click')
    await flushPromises()
    expect(createPayment).toHaveBeenCalledOnce()
    expect(createPayment).toHaveBeenCalledWith({ offerAccepted: true, offerVersion: 'offer-current', tariffCode: 'pro-45d' })
  })

  it('shows paid access and a daily-card exit for an authenticated preview whose unlock was denied', async () => {
    const { wrapper, router } = await mountResult({ ...sample, isPreview: true }, () => {
      enableFreeAccountCheckout()
      useReadingStore().guestUnlockBlocked = true
      useReadingStore().error = 'Бесплатный расклад уже использован.'
    })
    await flushPromises()
    expect(wrapper.get('[data-testid="guest-unlock"]').text()).toContain('сейчас недоступен бесплатно')
    expect(wrapper.get('[role="alert"]').text()).toContain('Бесплатный расклад уже использован')
    expect(wrapper.get('[data-testid="result-paid-offer"]').isVisible()).toBe(true)
    expect(wrapper.findAll('button').some(button => button.text() === 'Открыть полное толкование')).toBe(false)
    const exit = wrapper.findAll('button').find(button => button.text() === 'Перейти к карте дня')!
    await exit.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('home')
  })

  it.each(['guest', 'preview', 'subscriber', 'disabled', 'missing-product', 'unknown-subscription', 'refreshing-subscription', 'loading'])
  ('does not offer payment for %s', async (reason) => {
    const { wrapper } = await mountResult({ ...sample, isPreview: reason === 'preview' }, () => {
      enableFreeAccountCheckout()
      const auth = useAuthStore()
      const config = usePublicConfigStore()
      if (reason === 'guest') auth.token = null
      if (reason === 'subscriber') auth.subscription!.isActive = true
      if (reason === 'disabled') config.paymentsEnabled = false
      if (reason === 'missing-product') config.paymentProducts = []
      if (reason === 'unknown-subscription') auth.subscription = null
      if (reason === 'refreshing-subscription') auth.subscriptionLoading = true
      if (reason === 'loading') useReadingStore().loading = true
    })
    await finishTyping()
    expect(wrapper.find('[data-testid="result-paid-offer"]').exists()).toBe(false)
    expect(createPayment).not.toHaveBeenCalled()
  })

  it('waits for stream completion even when all currently received text has been displayed', async () => {
    const { wrapper } = await mountResult(sample, () => {
      enableFreeAccountCheckout()
      const store = useReadingStore()
      store.cardsReady = true
      store.streamingDone = false
      store.streamingText = sample.interpretation!
    })
    await finishTyping()
    expect(wrapper.find('[data-testid="result-paid-offer"]').exists()).toBe(false)
    useReadingStore().streamingDone = true
    await flushPromises()
    expect(wrapper.find('[data-testid="result-paid-offer"]').exists()).toBe(true)
  })
})
