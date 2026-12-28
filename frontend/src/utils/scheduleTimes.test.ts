import { describe, expect, it } from 'vitest'
import { fromLocalInput, nextWeekdayAt, toLocalInput, tomorrowAt } from './scheduleTimes'

// Sunday 27 December 2026, 21:30, in whatever zone the test runs in.
const sunday = new Date(2026, 11, 27, 21, 30)

describe('the times offered', () => {
  it('is tomorrow at eight, local time', () => {
    expect(tomorrowAt(sunday, 8)).toEqual(new Date(2026, 11, 28, 8, 0))
  })

  it('crosses into a new year', () => {
    expect(tomorrowAt(new Date(2026, 11, 31, 18, 0), 8)).toEqual(new Date(2027, 0, 1, 8, 0))
  })

  it('is the next Monday, and on a Monday the one after', () => {
    expect(nextWeekdayAt(sunday, 1, 8)).toEqual(new Date(2026, 11, 28, 8, 0))
    expect(nextWeekdayAt(new Date(2026, 11, 28, 7, 0), 1, 8)).toEqual(new Date(2027, 0, 4, 8, 0))
    expect(nextWeekdayAt(new Date(2026, 11, 30, 12, 0), 1, 8)).toEqual(new Date(2027, 0, 4, 8, 0))
  })
})

describe('the field for another time', () => {
  it('shows a time and reads it back', () => {
    expect(toLocalInput(new Date(2027, 0, 4, 8, 5))).toBe('2027-01-04T08:05')
    expect(fromLocalInput('2027-01-04T08:05')).toEqual(new Date(2027, 0, 4, 8, 5))
  })

  it('reads an empty or half-filled field as no time', () => {
    expect(fromLocalInput('')).toBeNull()
    expect(fromLocalInput('2027-01-04')).toBeNull()
  })
})
