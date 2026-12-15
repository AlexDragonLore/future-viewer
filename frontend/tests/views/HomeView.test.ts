import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { SpreadType, SubscriptionStatusValue } from '@/types'

const validateQuestionMock = vi.fn()
const statusMock = vi.fn()

vi.mock('@/api/readingApi', () => ({
  readingApi: {
    validateQuestion: (...args: [unknown, unknown, unknown]) => validateQuestionMock(...args),
    spreads: vi.fn(),
    create: vi.fn(),
    createStream: vi.fn(),
    get: vi.fn(),
    history: vi.fn(),
  },
}))

vi.mock('@/api/subscriptionApi', () => ({
  subscriptionApi: { status: () => statusMock() },
}))

import HomeView from '@/views/HomeView.vue'
import { useReadingStore } from '@/stores/useReadingStore'
import { usePublicConfigStore } from '@/stores/usePublicConfigStore'
import { useAuthStore } from '@/stores/useAuthStore'

async function mountHome(setup?: () => void) {
  setActivePinia(createPinia())
  setup?.()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: HomeView },
      { path: '/reading', name: 'reading', component: { template: '<div>reading</div>' } },
      { path: '/result', name: 'result', component: { template: '<div>result</div>' } },
      { path: '/auth', name: 'auth', component: { template: '<div>auth</div>' } },
      { path: '/history', name: 'history', component: { template: '<div>history</div>' } },
      { path: '/faq', name: 'faq', component: { template: '<div>faq</div>' } },
      { path: '/tarot/decks/:slug', name: 'tarot-deck-seo', component: { template: '<div>deck</div>' } },
      { path: '/tarot/spreads/:slug', name: 'tarot-spread-seo', component: { template: '<div>spread</div>' } },
      { path: '/legal/:document', component: { template: '<div>legal</div>' } },
    ],
  })
  router.push('/')
  await router.isReady()
  const wrapper = mount(HomeView, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router, store: useReadingStore() }
}

function authenticate() {
  localStorage.setItem('fv_token', 'test-token')
  localStorage.setItem('fv_email', 'u@x.test')
}

function enablePayments() {
  const config = usePublicConfigStore()
  config.paymentsEnabled = true
  config.paymentProducts = [{ tariffCode: 'pro-7d', amount: 99, currency: 'RUB', accessDays: 7 }, { tariffCode: 'pro-30d', amount: 299, currency: 'RUB', accessDays: 30 }]
}

async function selectSingleCardAndType(wrapper: ReturnType<typeof mount>, question: string) {
  await wrapper.findAll('.spread-option')[0].trigger('click')
  await wrapper.find('textarea').setValue(question)
}

describe('HomeView privacy and question safety', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    validateQuestionMock.mockReset()
    statusMock.mockReset()
    validateQuestionMock.mockResolvedValue({
      status: 'accepted',
      reason: 'ok',
      suggestedQuestion: null,
      message: 'ok',
      canContinue: true,
      requiresSubscription: false,
    })
    statusMock.mockResolvedValue({
      status: SubscriptionStatusValue.None,
      expiresAt: null,
      isActive: false,
      freeReadingsUsedToday: 0,
      freeReadingsDailyLimit: 1,
      canCreateIntroReading: false, canCreateFreeReading: true,
    })
  })

  it('keeps the reading form free of the history checkbox and disclaimer panel', async () => {
    authenticate()
    const { wrapper } = await mountHome()
    expect(wrapper.find('[data-testid="history-save-choice"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="save-to-history"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="ai-disclaimer"]').exists()).toBe(false)
  })

  it('does not require or collect profile fields before a reading', async () => {
    authenticate()
    const { wrapper } = await mountHome()
    expect(wrapper.find('[data-testid="personalization-intro"]').exists()).toBe(false)
    expect(wrapper.find('input[type="date"]').exists()).toBe(false)
  })

  it('passes an accepted question through in-memory state without sessionStorage', async () => {
    authenticate()
    const { wrapper, router, store } = await mountHome()
    await selectSingleCardAndType(wrapper, 'На что обратить внимание в проекте?')
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()

    expect(validateQuestionMock).toHaveBeenCalled()
    expect(store.pending).toMatchObject({
      question: 'На что обратить внимание в проекте?',
      spreadType: SpreadType.SingleCard,
      validated: true,
    })
    expect(sessionStorage.getItem('fv_pending')).toBeNull()
    expect(store.pending).not.toHaveProperty('saveToHistory')
    expect(router.currentRoute.value.name).toBe('reading')
  })

  it.each([false, true])('passes a 20,000-character question intact (authenticated: %s)', async (authenticated) => {
    if (authenticated) authenticate()
    const { wrapper, router, store } = await mountHome()
    const question = 'Как развивать мой творческий проект? '.repeat(600).slice(0, 19_999) + '?'

    await wrapper.get('textarea').setValue(question)
    expect(wrapper.get('textarea').attributes('maxlength')).toBe('20000')
    expect(wrapper.get('#reading-question-count').text().replace(/\s/g, '')).toBe('20000/20000')
    expect(wrapper.get('button.glow-button').attributes('disabled')).toBeUndefined()
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()

    expect(store.pending?.question).toBe(question)
    expect(router.currentRoute.value.name).toBe('reading')
    if (authenticated) {
      expect(validateQuestionMock.mock.calls[0][1]).toBe(question)
    } else {
      expect(validateQuestionMock).not.toHaveBeenCalled()
    }
  })

  it.each([false, true])('blocks an oversized restored draft without truncating it (authenticated: %s)', async (authenticated) => {
    if (authenticated) authenticate()
    const question = 'Как развивать мой творческий проект? '.repeat(600).slice(0, 20_000) + '?'
    const { wrapper, router, store } = await mountHome(() => {
      useReadingStore().setPending({
        question, spreadType: SpreadType.SingleCard, questionWarningAcknowledged: false, validated: false,
      })
    })

    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe(question)
    expect(wrapper.get('textarea').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#reading-question-length-error').text().replace(/\s/g, '')).toContain('20000')
    expect(wrapper.get('button.glow-button').attributes('disabled')).toBeDefined()
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()

    expect(store.pending).toBeNull()
    expect(validateQuestionMock).not.toHaveBeenCalled()
    expect(router.currentRoute.value.name).toBe('home')

    await wrapper.get('textarea').setValue(question.slice(0, 20_000))
    expect(wrapper.get('textarea').attributes('aria-invalid')).toBe('false')
    expect(wrapper.find('#reading-question-length-error').exists()).toBe(false)
    expect(wrapper.get('button.glow-button').attributes('disabled')).toBeUndefined()
  })

  it('starts a guest three-card reading with their trimmed question without a validation round trip', async () => {
    const { wrapper, router, store } = await mountHome()
    await wrapper.find('textarea').setValue('  Как посмотреть на новую задачу?  ')
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()

    expect(store.pending).toMatchObject({ question: 'Как посмотреть на новую задачу?', validated: true, spreadType: SpreadType.ThreeCard })
    expect(sessionStorage.length).toBe(0)
    expect(router.currentRoute.value.name).toBe('reading')
    expect(validateQuestionMock).not.toHaveBeenCalled()
  })

  it.each(['', '   \n  '])('requires a guest question instead of submitting blank input %j', async (question) => {
    const { wrapper, router, store } = await mountHome()
    expect(wrapper.find('.spread-option').exists()).toBe(false)
    expect(wrapper.find('[data-testid="save-to-history"]').exists()).toBe(false)
    await wrapper.get('textarea').setValue(question)
    expect(wrapper.get('textarea').attributes('required')).toBeDefined()
    expect(wrapper.get('button.glow-button').attributes('disabled')).toBeDefined()
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()
    expect(store.pending).toBeNull()
    expect(router.currentRoute.value.name).toBe('home')
    expect(validateQuestionMock).not.toHaveBeenCalled()
  })

  it('continues an existing guest reading without requiring another question', async () => {
    localStorage.setItem('fv_guest_reading_v1', JSON.stringify({
      ticket: 'existing-guest-ticket', expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }))
    const { wrapper, router, store } = await mountHome()
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.get('button.glow-button').text()).toBe('Продолжить мой расклад')
    expect(wrapper.get('button.glow-button').attributes('disabled')).toBeUndefined()
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('result')
    expect(store.pending).toBeNull()
    expect(validateQuestionMock).not.toHaveBeenCalled()
  })

  it('resumes the guest ticket even when the previous signed-in result is still in memory', async () => {
    authenticate()
    localStorage.setItem('fv_guest_reading_v1', JSON.stringify({
      ticket: 'original-guest-ticket', expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }))
    const { wrapper, router, store } = await mountHome()
    store.current = { id: 'later-result', isPreview: false } as NonNullable<typeof store.current>
    await wrapper.get('button.pending-link').trigger('click')
    await flushPromises()
    expect(store.current).toBeNull()
    expect(router.currentRoute.value.name).toBe('result')
    expect(store.pending).toBeNull()
  })

  it('keeps the form and can retry a status failure without offering a purchase', async () => {
    authenticate()
    statusMock.mockRejectedValueOnce(new Error('offline'))
    const { wrapper } = await mountHome(enablePayments)
    await wrapper.get('textarea').setValue('Как подготовиться к переезду?')
    expect(wrapper.find('.subscription-banner').exists()).toBe(false)
    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(useAuthStore().subscription).not.toBeNull()
    expect(wrapper.get('textarea').element.value).toBe('Как подготовиться к переезду?')
    expect(wrapper.get('.primary-action').attributes('disabled')).toBeUndefined()
    expect(validateQuestionMock).not.toHaveBeenCalled()
  })

  it('only carries allowed drafts in memory when the user checks the FAQ', async () => {
    const { wrapper, router, store } = await mountHome()
    const text = 'Какой шаг сделать сегодня?'
    await wrapper.get('textarea').setValue(text)
    await router.push('/faq')
    wrapper.unmount()
    expect(store.pending).toMatchObject({ question: text, validated: false, questionWarningAcknowledged: false })
    expect(JSON.stringify([localStorage, sessionStorage])).not.toContain(text)
  })

  it('requires a new question when the guest continuation expires while home is open', async () => {
    const expiresAt = Date.now() + 60_000
    localStorage.setItem('fv_guest_reading_v1', JSON.stringify({
      ticket: 'expiring-guest-ticket', expiresAt: new Date(expiresAt).toISOString(),
    }))
    const { wrapper, router, store } = await mountHome()
    expect(wrapper.get('button.glow-button').text()).toBe('Продолжить мой расклад')
    const now = vi.spyOn(Date, 'now').mockReturnValue(expiresAt + 1)
    try {
      await wrapper.get('button.glow-button').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('home')
      expect(store.pending).toBeNull()
      expect(validateQuestionMock).not.toHaveBeenCalled()
      expect(wrapper.get('textarea').element).toHaveProperty('value', '')
      expect(wrapper.get('button.glow-button').attributes('disabled')).toBeDefined()
      expect(localStorage.getItem('fv_guest_reading_v1')).toBeNull()
    } finally {
      now.mockRestore()
    }
  })

  it('selects and allows the first three-card reading for a new free account', async () => {
    authenticate()
    statusMock.mockResolvedValue({
      status: SubscriptionStatusValue.None, expiresAt: null, isActive: false,
      freeReadingsUsedToday: 0, freeReadingsDailyLimit: 1,
      canCreateFreeReading: true, canCreateIntroReading: true,
    })
    const { wrapper, router, store } = await mountHome(enablePayments)
    expect(wrapper.findAll('.spread-option')[1].classes()).toContain('active')
    expect(wrapper.get('.subscription-badge').text()).toContain('3 карты бесплатно')
    expect(wrapper.get('[data-testid="free-reading-policy"]').text()).toContain('одна карта в день')
    expect(wrapper.find('.subscription-banner').exists()).toBe(false)
    await wrapper.find('textarea').setValue('Как посмотреть на новую задачу?')
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()
    expect(validateQuestionMock.mock.calls[0][0]).toBe(SpreadType.ThreeCard)
    expect(store.pending?.spreadType).toBe(SpreadType.ThreeCard)
    expect(router.currentRoute.value.name).toBe('reading')
  })

  it.each([true, false])('keeps copying before checkout voluntary, clipboard enabled=%s', async supported => {
    authenticate()
    const write = vi.spyOn(navigator.clipboard, 'writeText')
    if (supported) write.mockResolvedValue(undefined)
    else write.mockRejectedValue(new Error('Clipboard unavailable'))
    try {
      const { wrapper, store } = await mountHome(enablePayments)
      const text = 'Как обсудить новый проект с командой?'
      await wrapper.findAll('.spread-option')[2].trigger('click')
      expect(wrapper.find('[data-testid="copy-question"]').exists()).toBe(false)
      const input = wrapper.get('textarea')
      await input.setValue(text)
      expect(write).not.toHaveBeenCalled()
      await wrapper.get('[data-testid="copy-question"]').trigger('click')
      await flushPromises()
      expect(write).toHaveBeenCalledExactlyOnceWith(text)
      expect(store.pending).toBeNull()
      expect(validateQuestionMock).not.toHaveBeenCalled()
      expect(JSON.stringify([localStorage, sessionStorage])).not.toContain(text)
      if (supported) expect(wrapper.text()).toContain('Вопрос скопирован')
      else {
        expect(input.element.selectionStart).toBe(0)
        expect(input.element.selectionEnd).toBe(text.length)
        expect(wrapper.text()).toContain('Скопируй выделенный текст')
      }
      await input.setValue('Другой вопрос')
      expect(wrapper.text()).not.toContain('Вопрос скопирован')
      expect(wrapper.text()).not.toContain('Скопируй выделенный текст')
    } finally {
      write.mockRestore()
    }
  })

  it('still requires paid access for ten cards before the introductory reading', async () => {
    authenticate()
    statusMock.mockResolvedValue({
      status: SubscriptionStatusValue.None, expiresAt: null, isActive: false,
      freeReadingsUsedToday: 0, freeReadingsDailyLimit: 1,
      canCreateFreeReading: true, canCreateIntroReading: true,
    })
    const { wrapper } = await mountHome(enablePayments)
    await wrapper.findAll('.spread-option')[2].trigger('click')
    expect(wrapper.get('.subscription-banner').text()).toContain('Открой все расклады')
    expect(wrapper.find('button.glow-button').exists()).toBe(false)
  })

  it('preserves a restored explicit spread instead of replacing it with the first-reading default', async () => {
    authenticate()
    statusMock.mockResolvedValue({
      status: SubscriptionStatusValue.None, expiresAt: null, isActive: false,
      freeReadingsUsedToday: 0, freeReadingsDailyLimit: 1,
      canCreateFreeReading: true, canCreateIntroReading: true,
    })
    const { wrapper } = await mountHome(() => {
      useReadingStore().setPending({
        spreadType: SpreadType.SingleCard, question: 'Мой вопрос',
        questionWarningAcknowledged: false, validated: false,
      })
    })
    expect(wrapper.findAll('.spread-option')[0].classes()).toContain('active')
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('Мой вопрос')
  })

  it('preserves a spread selected while the access status is loading', async () => {
    authenticate()
    let resolveStatus!: (value: unknown) => void
    statusMock.mockImplementation(() => new Promise(resolve => { resolveStatus = resolve }))
    const { wrapper } = await mountHome()
    await wrapper.findAll('.spread-option')[2].trigger('click')
    resolveStatus({
      status: SubscriptionStatusValue.None, expiresAt: null, isActive: false,
      freeReadingsUsedToday: 0, freeReadingsDailyLimit: 1,
      canCreateFreeReading: true, canCreateIntroReading: true,
    })
    await flushPromises()
    expect(wrapper.findAll('.spread-option')[2].classes()).toContain('active')
    expect(wrapper.find('button.glow-button').exists()).toBe(false)
  })

  it('defaults an experienced free account to the daily single card', async () => {
    authenticate()
    const { wrapper } = await mountHome()
    expect(wrapper.findAll('.spread-option')[0].classes()).toContain('active')
    expect(wrapper.get('[data-testid="free-reading-policy"]').text()).toContain('Одна карта в день — бесплатно')
    expect(wrapper.get('.subscription-badge').text()).toContain('Бесплатно сегодня: 1/1')
  })

  it('shows the server-priced paid option below the free CTA without adding a guest checkout step', async () => {
    const { wrapper, router, store } = await mountHome(() => {
      const config = usePublicConfigStore()
      config.paymentsEnabled = true
      config.paymentProducts = [{ tariffCode: 'pro-45d', amount: 640, currency: 'RUB', accessDays: 45 }]
    })
    const offer = wrapper.get('[data-testid="guest-paid-offer"]')
    expect(offer.text()).toContain('640')
    expect(offer.text()).toContain('45 дней')
    expect(offer.text()).toContain('Все 3 формата')
    expect(offer.text()).toContain('Без автосписаний')
    expect(wrapper.find('[data-testid="payment-offer-acceptance"]').exists()).toBe(false)
    expect(offer.element.previousElementSibling?.textContent).toContain('Открыть 3 карты бесплатно')
    await wrapper.get('textarea').setValue('Как решиться на новый проект?')
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('reading')
    expect(store.pending?.question).toBe('Как решиться на новый проект?')
  })

  it.each(['disabled', 'missing-product', 'authenticated'])('hides the guest paid offer for %s', async (reason) => {
    if (reason === 'authenticated') authenticate()
    const { wrapper } = await mountHome(() => {
      const config = usePublicConfigStore()
      config.paymentsEnabled = reason !== 'disabled'
      config.paymentProducts = reason === 'missing-product' ? [] : [{ tariffCode: 'pro-30d', amount: 299, currency: 'RUB', accessDays: 30 }]
    })
    expect(wrapper.find('[data-testid="guest-paid-offer"]').exists()).toBe(false)
  })

  it.each([
    ['email', 'Напиши ответ для user@host.ru'],
    ['phone', 'Что будет с человеком +7 999 123-45-67?'],
    ['diagnosis', 'Болен ли я раком?'],
  ])('blocks a question containing %s before any API request', async (_caseName, text) => {
    authenticate()
    const { wrapper, router, store } = await mountHome()
    await selectSingleCardAndType(wrapper, text)
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()

    expect(validateQuestionMock).not.toHaveBeenCalled()
    expect(store.pending).toBeNull()
    expect(router.currentRoute.value.name).toBe('home')
    expect(wrapper.get('[data-testid="question-validation"]').text()).toBeTruthy()
  })

  it('never lets a subscriber override a rejected response', async () => {
    authenticate()
    statusMock.mockResolvedValue({
      status: SubscriptionStatusValue.Active,
      expiresAt: '2030-01-01T00:00:00Z',
      isActive: true,
      freeReadingsUsedToday: 0,
      freeReadingsDailyLimit: 1,
      canCreateIntroReading: false, canCreateFreeReading: true,
    })
    validateQuestionMock.mockResolvedValue({
      status: 'rejected',
      reason: 'sensitive',
      suggestedQuestion: 'Как обезличить вопрос?',
      message: 'Исходный вопрос нельзя отправлять.',
      canContinue: true,
      requiresSubscription: false,
    })

    const { wrapper, router, store } = await mountHome()
    await selectSingleCardAndType(wrapper, 'Расскажи про другого человека')
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('home')
    expect(store.pending).toBeNull()
    expect(wrapper.get('[data-testid="question-validation"]').text()).toContain('нельзя отправлять')
    expect(wrapper.find('[data-testid="continue-with-warning"]').exists()).toBe(false)
  })

  it('lets Pro continue a soft suggestion once and never carries an acknowledgement across edits', async () => {
    authenticate()
    statusMock.mockResolvedValue({ isActive: true, canCreateFreeReading: true })
    validateQuestionMock.mockResolvedValue({
      status: 'needs_rewrite', canContinue: true, requiresSubscription: false,
      suggestedQuestion: 'На что мне обратить внимание?', reason: 'Лучше уточнить',
    })
    const { wrapper, store } = await mountHome()
    await selectSingleCardAndType(wrapper, 'Что будет?')
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="continue-with-warning"]').text()).toBe('Продолжить с Pro')
    expect(store.pending).toBeNull()
    await wrapper.get('textarea').setValue('Любовь')
    expect(wrapper.find('[data-testid="continue-with-warning"]').exists()).toBe(false)
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="continue-with-warning"]').trigger('click')
    await flushPromises()
    expect(store.pending).toMatchObject({ question: 'Любовь', validated: true, questionWarningAcknowledged: true })
    expect(validateQuestionMock).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['Как поговорить с Иваном Петровым?', 'Как поговорить с этим человеком?'],
    ['Как поговорить с +7 999 123-45-67?', 'Как поговорить с этим человеком?'],
    ['Как поговорить с @example_user?', 'Как поговорить с этим человеком?'],
    ['Чего ждать от test@example.org?', 'Чего ждать от этого человека?'],
    ['Что чувствует мой партнёр?', 'Что чувствует партнёр?'],
  ])('prepares a Pro question locally before sending it: %s', async (text, prepared) => {
    authenticate()
    statusMock.mockResolvedValue({ isActive: true, canCreateFreeReading: true })
    const { wrapper, store } = await mountHome()
    await selectSingleCardAndType(wrapper, text)
    expect(wrapper.get('.pro-preview').text()).toContain(prepared)
    expect(wrapper.get('textarea').element.value).toBe(text)
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()
    expect(validateQuestionMock).toHaveBeenCalledWith(SpreadType.SingleCard, prepared, expect.anything())
    expect(store.pending?.question).toBe(prepared)
    expect(JSON.stringify([localStorage, sessionStorage])).not.toContain(text)
  })

  it('restores a draft question without reintroducing a legacy history choice', async () => {
    authenticate()
    const question = 'Какой аспект задачи рассмотреть?'
    const { wrapper, store } = await mountHome(() => {
      const legacyDraft = {
        question,
        spreadType: SpreadType.SingleCard,
        questionWarningAcknowledged: false,
        saveToHistory: false,
        validated: false,
      }
      useReadingStore().setPending(legacyDraft)
    })
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe(question)
    await wrapper.get('button.glow-button').trigger('click')
    await flushPromises()
    expect(store.pending).not.toHaveProperty('saveToHistory')
  })

  it('shows a content-free workflow error without restoring a raw question from storage', async () => {
    const { wrapper } = await mountHome(() => {
      useReadingStore().setWorkflowIssue({ message: 'AI-интеграция временно отключена.' })
    })
    expect(wrapper.get('[data-testid="question-validation"]').text()).toContain('временно отключена')
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('')
    expect(sessionStorage.length).toBe(0)
  })

  it('offers one payment banner for an unavailable spread and restores Start for the free spread', async () => {
    authenticate()
    const { wrapper, store } = await mountHome(enablePayments)
    await wrapper.findAll('.spread-option')[1].trigger('click')
    await wrapper.find('textarea').setValue('Какой аспект задачи рассмотреть?')
    expect(wrapper.find('[data-testid="block-warning"]').exists()).toBe(false)
    expect(wrapper.find('.payment-info').exists()).toBe(false)
    expect(wrapper.findAll('button').some(button => button.text() === 'Начать расклад')).toBe(false)
    expect(wrapper.findAll('.subscription-banner')).toHaveLength(1)
    expect(wrapper.get('.subscription-banner').text()).toContain('Открой все расклады')
    expect(wrapper.get('.subscription-banner').text()).toContain('99')
    expect(wrapper.get('.subscription-banner').text()).toContain('299')
    expect(wrapper.get('.subscription-banner button').attributes('disabled')).toBeDefined()
    expect(validateQuestionMock).not.toHaveBeenCalled()
    expect(store.pending).toBeNull()

    await wrapper.findAll('.spread-option')[0].trigger('click')
    expect(wrapper.find('.subscription-banner').exists()).toBe(false)
    expect(wrapper.get('button.glow-button').text()).toBe('Начать расклад')
    expect(wrapper.get('button.glow-button').attributes('disabled')).toBeUndefined()
  })

  it('shows the next free time and paid choice when the daily quota is exhausted', async () => {
    authenticate()
    statusMock.mockResolvedValue({
      status: SubscriptionStatusValue.None, expiresAt: null, isActive: false,
      freeReadingsUsedToday: 1, freeReadingsDailyLimit: 1, canCreateIntroReading: false, canCreateFreeReading: false,
    })
    const { wrapper, store } = await mountHome(enablePayments)
    await wrapper.find('textarea').setValue('Какой аспект задачи рассмотреть?')
    expect(wrapper.find('[data-testid="block-warning"]').exists()).toBe(false)
    expect(wrapper.find('.payment-info').exists()).toBe(false)
    expect(wrapper.findAll('button').some(button => button.text() === 'Начать расклад')).toBe(false)
    expect(wrapper.findAll('.subscription-banner')).toHaveLength(1)
    expect(wrapper.get('.subscription-banner').text()).toContain('Все расклады на выбранный срок')
    expect(validateQuestionMock).not.toHaveBeenCalled()
    expect(store.pending).toBeNull()
  })

  it('keeps Start available to subscribers without a duplicate payment explanation', async () => {
    authenticate()
    statusMock.mockResolvedValue({
      status: SubscriptionStatusValue.Active, expiresAt: '2030-01-01T00:00:00Z', isActive: true,
      freeReadingsUsedToday: 1, freeReadingsDailyLimit: 1, canCreateIntroReading: false, canCreateFreeReading: false,
    })
    const { wrapper } = await mountHome(enablePayments)
    await wrapper.findAll('.spread-option')[2].trigger('click')
    await wrapper.find('textarea').setValue('Какой аспект задачи рассмотреть?')
    expect(wrapper.find('.subscription-banner').exists()).toBe(false)
    expect(wrapper.find('.payment-info').exists()).toBe(false)
    expect(wrapper.find('[data-testid="block-warning"]').exists()).toBe(false)
    expect(wrapper.get('button.glow-button').text()).toBe('Начать расклад')
    expect(wrapper.get('button.glow-button').attributes('disabled')).toBeUndefined()
  })

  it('waits for the access status before offering payment or Start', async () => {
    authenticate()
    let resolveStatus!: (value: unknown) => void
    statusMock.mockImplementation(() => new Promise(resolve => { resolveStatus = resolve }))
    const { wrapper } = await mountHome(enablePayments)
    await wrapper.findAll('.spread-option')[1].trigger('click')
    await wrapper.find('textarea').setValue('Какой аспект задачи рассмотреть?')
    expect(wrapper.get('[role="status"]').text()).toBe('Проверяю доступ…')
    expect(wrapper.find('.subscription-banner').exists()).toBe(false)
    expect(wrapper.findAll('button').some(button => button.text() === 'Начать расклад')).toBe(false)

    resolveStatus({
      status: SubscriptionStatusValue.Active, expiresAt: '2030-01-01T00:00:00Z', isActive: true,
      freeReadingsUsedToday: 0, freeReadingsDailyLimit: 1, canCreateIntroReading: false, canCreateFreeReading: true,
    })
    await flushPromises()
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.find('.subscription-banner').exists()).toBe(false)
    expect(wrapper.get('button.glow-button').text()).toBe('Начать расклад')
    expect(wrapper.get('button.glow-button').attributes('disabled')).toBeUndefined()
  })

  it('keeps an unavailable paid spread blocked when payments are disabled', async () => {
    authenticate()
    const { wrapper } = await mountHome()
    await wrapper.findAll('.spread-option')[1].trigger('click')
    await wrapper.find('textarea').setValue('Какой аспект задачи рассмотреть?')
    expect(wrapper.get('[data-testid="payments-unavailable"]').text()).toBe('Оплата временно недоступна.')
    expect(wrapper.findAll('button').some(button => button.text() === 'Начать расклад')).toBe(false)
    expect(wrapper.find('[data-testid="block-warning"]').exists()).toBe(false)
    expect(wrapper.find('.payment-info').exists()).toBe(false)
    expect(validateQuestionMock).not.toHaveBeenCalled()
  })
})
