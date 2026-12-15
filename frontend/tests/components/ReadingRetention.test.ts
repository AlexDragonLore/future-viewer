import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ReadingRetention from '@/components/admin/ReadingRetention.vue'

const props = {
  from: '2026-10-01', through: '2026-10-28',
  rows: [
    { date: '2026-10-28', started: 100, returnedD1: null, returnedD7: null },
    { date: '2026-10-25', started: 6, returnedD1: 0, returnedD7: null },
    { date: '2026-10-01', started: 4, returnedD1: 2, returnedD7: 1 },
  ],
}

describe('ReadingRetention', () => {
  it('weights by eligible accounts, including zero returns, excluding incomplete days', () => {
    const page = mount(ReadingRetention, { props })
    expect(page.get('[data-testid="retention-D1"] strong').text()).toMatch(/20\s*%/)
    expect(page.get('[data-testid="retention-D1"]').text()).toContain('2 из 10')
    expect(page.get('[data-testid="retention-D7"] strong').text()).toMatch(/25\s*%/)
    expect(page.get('[data-testid="retention-D7"]').text()).toContain('1 из 4')
    expect(page.findAll('tbody tr')[0].text()).toContain('——')
  })

  it('filters by first date, distinguishes no cohorts and immature days, and restores the window', async () => {
    const page = mount(ReadingRetention, { props })
    const [start, end] = page.findAll('input')
    await start.setValue('2026-10-25')
    expect(page.get('[data-testid="retention-D7"]').text()).toContain('Ещё рано считать')
    expect(page.get('[data-testid="retention-D1"]').text()).toContain('0 из 6')
    await end.setValue('2026-10-03')
    expect(page.find('[role="alert"]').exists()).toBe(true)
    expect(page.find('table').exists()).toBe(false)
    await start.setValue('2026-10-02')
    expect(page.text()).toContain('нет первых раскладов')
    await page.get('button').trigger('click')
    expect(page.findAll('tbody tr')).toHaveLength(3)
  })
})
