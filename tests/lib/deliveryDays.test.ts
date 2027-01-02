import { describe, it, expect } from 'vitest'
import { formatDeliveryDays, isEveryDay, parseDeliveryDays, toggleAllDays, toggleDay, WEEK_DAYS } from '@/lib/deliveryDays'

// Owner, 2026-12-31: a farmer delivers on two or three days a week, not daily.

const en = (e: string) => e
const te = (_: string, t: string) => t

describe('delivery days', () => {
  // USE: the numbers are Date.getDay()'s. One off, and every buyer is told the wrong day.
  it('numbers match Date.getDay()', () => {
    // 2027-01-03 is a Sunday.
    for (const d of WEEK_DAYS) {
      const date = new Date(Date.UTC(2027, 0, 3 + d.n))
      expect(date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })).toBe(d.en)
      expect(date.getUTCDay()).toBe(d.n)
    }
  })
  it('keeps real weekdays only, Monday first, once each', () => {
    expect(parseDeliveryDays([0, 5, 2, 5, '2', 9, -1, null, 'x', '', 1.5])).toEqual([2, 5, 0])
    for (const junk of [null, undefined, 'Mon', 3, {}]) expect(parseDeliveryDays(junk)).toEqual([])
  })
  it('a tap adds a day, a second tap takes it off', () => {
    expect(toggleDay([5], 2)).toEqual([2, 5])
    expect(toggleDay([2, 5], 2)).toEqual([5])
  })
  // Owner, 2027-01-02: an "All" button after Sun, for sellers who go every day.
  it('All picks every day; again clears them; one day off is no longer All', () => {
    const all = toggleAllDays([2, 5])
    expect(all).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(parseDeliveryDays(all)).toEqual(all)
    expect(isEveryDay(all)).toBe(true)
    expect(toggleAllDays(all)).toEqual([])
    expect(isEveryDay(toggleDay(all, 3))).toBe(false)
    expect(isEveryDay([])).toBe(false)
    expect(formatDeliveryDays(all, en)).toBe('Every day')
    expect(formatDeliveryDays(all, te)).toBe('ప్రతి రోజు')
  })
  it('reads in both languages', () => {
    expect(formatDeliveryDays([5, 2], en)).toBe('Tue, Fri')
    expect(formatDeliveryDays([0], te)).toBe('ఆది')
  })
})
