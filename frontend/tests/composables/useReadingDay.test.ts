import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { useAuthStore } from '@/stores/useAuthStore'
import { questionForDay, useReadingDay } from '@/composables/useReadingDay'
import { cardCalendar, morningAfter } from '@/utils/cardCalendar'

const Day = defineComponent({ setup: () => useReadingDay(), template: '<p>{{ dailyQuestion }}</p>' })

describe('daily reading and private calendar event', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-31T23:59:59Z'))
    setActivePinia(createPinia())
    localStorage.clear()
  })

  afterEach(() => { vi.useRealTimers() })

  it('switches to the promised prompt at midnight UTC and refreshes access only once', async () => {
    const auth = useAuthStore()
    auth.token = 'session'
    auth.subscription = {
      status: 0, isActive: false, expiresAt: null, canCreateIntroReading: false,
      freeReadingsDailyLimit: 1, freeReadingsUsedToday: 1, canCreateFreeReading: false,
      dailyResetAt: '2026-04-01T00:00:00Z',
    }
    const refresh = vi.spyOn(auth, 'refreshSubscription').mockResolvedValue()
    const wrapper = mount(Day)
    const promised = questionForDay(wrapper.vm.nextReset)
    expect(wrapper.text()).not.toBe(promised)
    await vi.advanceTimersByTimeAsync(1600)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(wrapper.text()).toBe(promised)
    expect(wrapper.vm.nextReset.toISOString()).toBe('2026-04-02T00:00:00.000Z')
    expect(refresh).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    vi.setSystemTime(new Date('2026-04-03T08:30:00Z'))
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(86_400_000)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('updates a tab left asleep for days without requesting access for a guest', () => {
    const refresh = vi.spyOn(useAuthStore(), 'refreshSubscription')
    const wrapper = mount(Day)
    vi.setSystemTime(new Date('2026-04-06T09:00:00Z'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(wrapper.vm.nextReset.toISOString()).toBe('2026-04-07T00:00:00.000Z')
    expect(refresh).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([0, 9, 20])('chooses 9 am local at or after a reset at %i:00', hour => {
    const reset = new Date(2026, 3, 5, hour)
    const morning = morningAfter(reset)
    expect(morning.getHours()).toBe(9)
    expect(morning.getDate()).toBe(hour > 9 ? 6 : 5)
    expect(morning.getTime()).toBeGreaterThanOrEqual(reset.getTime())
    const data = cardCalendar(morning)
    expect(data).toContain('CLASS:PRIVATE\r\n')
    expect(data).toContain('URL:' + window.location.origin + '/\r\n')
    expect(data).not.toMatch(/RRULE|ATTENDEE|DESCRIPTION|VALARM/)
  })
})
