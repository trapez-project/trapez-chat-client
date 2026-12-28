// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import CallEntry from './CallEntry'
import { WithI18n, aMessage } from '../test/matrix'
import { activateLanguage } from '../i18n/activate'
import type { CallRecord } from '../types/matrix'

const RANG_AT = 1_700_000_000_000

function entry(call: Partial<CallRecord>) {
  const message = aMessage({
    eventId: '$ring',
    sender: '@alice:example.org',
    senderDisplayName: 'Alice',
    msgtype: 'trapez.call',
    body: '',
    timestamp: RANG_AT,
    call: { video: false, expiresAt: RANG_AT + 60_000, mine: false, answered: false, declined: false, ...call },
  })
  return render(<CallEntry message={message} />, { wrapper: WithI18n })
}

describe('a call left behind in the channel', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('says it was missed once the ring is over', () => {
    vi.useFakeTimers({ now: RANG_AT + 61_000 })
    entry({})
    expect(screen.getByText('Missed call from Alice')).toBeInTheDocument()
    expect(document.getElementById('message-$ring')).not.toBeNull()
  })

  it('says somebody is calling while it rings, and turns into a missed call when it stops', () => {
    vi.useFakeTimers({ now: RANG_AT + 10_000 })
    entry({ video: true })
    expect(screen.getByText('Alice is calling')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(51_000)
    })
    expect(screen.getByText('Missed video call from Alice')).toBeInTheDocument()
  })

  it('turns into a missed call at once when the caller gives up', () => {
    vi.useFakeTimers({ now: RANG_AT + 5_000 })
    const message = (expiresAt: number) => aMessage({
      eventId: '$ring', senderDisplayName: 'Alice', msgtype: 'trapez.call', body: '', timestamp: RANG_AT,
      call: { video: false, expiresAt, mine: false, answered: false, declined: false },
    })
    const { rerender } = render(<CallEntry message={message(RANG_AT + 60_000)} />, { wrapper: WithI18n })
    expect(screen.getByText('Alice is calling')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(3_000)
    })
    // The caller left at RANG_AT + 7 s, which is already past.
    rerender(<CallEntry message={message(RANG_AT + 7_000)} />)
    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(screen.getByText('Missed call from Alice')).toBeInTheDocument()
  })

  it('says what this person did with it', () => {
    vi.useFakeTimers({ now: RANG_AT + 61_000 })
    const { unmount } = entry({ declined: true })
    expect(screen.getByText('Call from Alice, declined')).toBeInTheDocument()
    unmount()
    const answered = entry({ answered: true, video: true })
    expect(screen.getByText('Video call from Alice')).toBeInTheDocument()
    answered.unmount()
    entry({ mine: true })
    expect(screen.getByText('You started a call')).toBeInTheDocument()
  })

  it('offers nothing to press: nobody wrote it', () => {
    vi.useFakeTimers({ now: RANG_AT + 61_000 })
    entry({})
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('speaks German', async () => {
    await activateLanguage('de', document.documentElement)
    vi.useFakeTimers({ now: RANG_AT + 61_000 })
    entry({})
    expect(screen.getByText('Verpasster Anruf von Alice')).toBeInTheDocument()
    vi.useRealTimers()
    await activateLanguage('en', document.documentElement)
  })
})
