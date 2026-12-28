/**
 * The times "Send later" offers, worked out in the browser's own time zone.
 *
 * Local on purpose: "tomorrow at eight" means eight where the person is, and
 * the server is told only how many milliseconds to wait.
 */

/** The next day at `hour`:00, local time. */
export function tomorrowAt(now: Date, hour: number): Date {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hour, 0, 0, 0)
  return date
}

/**
 * The next `weekday` (0 is Sunday, 1 Monday) at `hour`:00, local time,
 * never today: on a Monday morning "Monday at eight" is next week's.
 */
export function nextWeekdayAt(now: Date, weekday: number, hour: number): Date {
  const ahead = ((weekday - now.getDay() + 7) % 7) || 7
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, hour, 0, 0, 0)
}

function two(n: number): string {
  return String(n).padStart(2, '0')
}

/** The value an `<input type="datetime-local">` shows for `date`. */
export function toLocalInput(date: Date): string {
  return (
    `${String(date.getFullYear())}-${two(date.getMonth() + 1)}-${two(date.getDate())}` +
    `T${two(date.getHours())}:${two(date.getMinutes())}`
  )
}

/** The time an `<input type="datetime-local">` holds, or null when it holds none. */
export function fromLocalInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null
  const [, y, mo, d, h, mi] = match.map(Number)
  const date = new Date(y, mo - 1, d, h, mi, 0, 0)
  return Number.isNaN(date.getTime()) ? null : date
}

/** The soonest a message may be scheduled for: a minute from now. */
export const SOONEST_MS = 60_000
