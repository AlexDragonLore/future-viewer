import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { saveGuestContinuation } from '@/utils/guestReading'
import { getPendingPayment, savePendingPayment } from '@/utils/pendingPayment'

const paymentStatusMock = vi.fn()
vi.mock('@/api/paymentApi', () => ({ paymentApi: { status: (id: string) => paymentStatusMock(id) } }))
const statusMock = vi.fn()
vi.mock('@/api/subscriptionApi', () => ({ subscriptionApi: { status: () => statusMock() } }))

import PaymentSuccessView from '@/views/PaymentSuccessView.vue'

async function mountPaymentSuccess() {
  setActivePinia(createPinia())
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div>home</div>' } },
      { path: '/result', component: { template: '<div>result</div>' } },
      { path: '/payment/success', component: PaymentSuccessView },
    ],
  })
  await router.push('/payment/success')
  const wrapper = mount(PaymentSuccessView, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

describe('PaymentSuccessView guest continuation', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('fv_user_id', 'user-1')
    paymentStatusMock.mockReset()
    localStorage.setItem('fv_token', 'verified-session')
    statusMock.mockResolvedValue({ isActive: true })
  })

  it('returns to the saved guest reading after paid access activates', async () => {
    saveGuestContinuation({ ticket: 'guest-ticket', expiresAt: new Date(Date.now() + 86_400_000).toISOString() })
    const { wrapper, router } = await mountPaymentSuccess()
    expect(wrapper.get('button').text()).toBe('Продолжить мой расклад')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/result')
  })

  it('keeps an existing subscription separate from a pending order and can retry the same payment', async () => {
    const id = '1'.repeat(32)
    savePendingPayment(id, 'user-1')
    paymentStatusMock.mockResolvedValueOnce({ paid: false, status: 'pending' })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ paid: true, status: 'succeeded' })
    const { wrapper } = await mountPaymentSuccess()
    expect(wrapper.get('h1').text()).toBe('Платёж в обработке')
    await wrapper.get('button.primary-action').trigger('click')
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Не удалось проверить оплату')
    expect(getPendingPayment('user-1')).toBe(id)
    await wrapper.get('button.primary-action').trigger('click')
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Доступ активен')
    expect(paymentStatusMock.mock.calls).toEqual([[id], [id], [id]])
    expect(getPendingPayment('user-1')).toBe(id)
    await wrapper.get('button').trigger('click')
    expect(getPendingPayment('user-1')).toBeNull()
  })

  it.each(['canceled', 'failed'])('does not present a %s payment as a new purchase', async status => {
    savePendingPayment('2'.repeat(32), 'user-1')
    paymentStatusMock.mockResolvedValue({ paid: false, status })
    const { wrapper } = await mountPaymentSuccess()
    expect(wrapper.get('h1').text()).toBe('Платёж не завершён')
    expect(wrapper.text()).not.toContain('Проверить оплату')
    expect(getPendingPayment('user-1')).toBeNull()
  })

  it('returns to the home when there is no saved guest reading', async () => {
    const { wrapper, router } = await mountPaymentSuccess()
    expect(wrapper.get('button').text()).toBe('К раскладам')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('keeps an unconfirmed payment on the normal home route even with a preview ticket', async () => {
    statusMock.mockResolvedValue({ isActive: false })
    saveGuestContinuation({ ticket: 'guest-ticket', expiresAt: new Date(Date.now() + 86_400_000).toISOString() })
    const { wrapper, router } = await mountPaymentSuccess()
    expect(wrapper.get('button').text()).toBe('На главную')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/')
  })
})
