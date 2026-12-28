// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import PinnedMessages from './PinnedMessages'
import { aMessage, renderWithMatrix } from '../test/matrix'
import { activateLanguage } from '../i18n/activate'

/**
 * The list of what a channel has pinned.
 *
 * Pinning itself is room state — one event holding the whole list — and the
 * functions that read and write it are covered in `src/matrix/messages.test.ts`.
 * What matters here is what a person sees: that the strip appears only when
 * there is something to show, that unpinning is offered only to somebody the
 * room would let do it, and that a pin pointing at a message the client has
 * not loaded says so instead of rendering an empty row.
 */

const pinned = aMessage({
  eventId: '$pinned',
  body: 'the release goes out on Thursday',
  senderDisplayName: 'Bob',
  sender: '@bob:example.org',
})

describe('the pinned strip', () => {
  it('stays out of the way when nothing is pinned', () => {
    const { container } = renderWithMatrix(<PinnedMessages />)
    expect(container).toBeEmptyDOMElement()
  })

  it('says how many there are, in words that match the number', () => {
    renderWithMatrix(<PinnedMessages />, {
      pinnedEventIds: ['$pinned'],
      messages: [pinned],
    })
    expect(screen.getByRole('button', { name: /1 pinned message$/ })).toBeInTheDocument()

    renderWithMatrix(<PinnedMessages />, {
      pinnedEventIds: ['$a', '$b'],
      messages: [],
    })
    expect(screen.getByRole('button', { name: /2 pinned messages/ })).toBeInTheDocument()
  })

  it('opens and closes the list, and says which it is doing', async () => {
    const { user } = renderWithMatrix(<PinnedMessages />, {
      pinnedEventIds: ['$pinned'],
      messages: [pinned],
    })

    const strip = screen.getByRole('button', { name: /1 pinned message/ })
    expect(strip).toHaveAttribute('aria-expanded', 'false')

    await user.click(strip)
    expect(strip).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('dialog', { name: 'Pinned messages' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close pinned messages' }))
    expect(screen.queryByRole('dialog', { name: 'Pinned messages' })).toBeNull()
  })
})

describe('the list itself', () => {
  it('shows each pinned message with who wrote it', async () => {
    const { user } = renderWithMatrix(<PinnedMessages />, {
      pinnedEventIds: ['$pinned'],
      messages: [pinned],
    })

    await user.click(screen.getByRole('button', { name: /1 pinned message/ }))
    const dialog = screen.getByRole('dialog', { name: 'Pinned messages' })

    expect(within(dialog).getByText('Bob')).toBeInTheDocument()
    expect(within(dialog).getByText('the release goes out on Thursday')).toBeInTheDocument()
  })

  it('admits when a pinned message is out of reach rather than showing a blank row', async () => {
    // Only the last events of a room are loaded today — ROADMAP.md, M1. A pin
    // that silently vanished would look as though somebody had unpinned it.
    const { user } = renderWithMatrix(<PinnedMessages />, {
      pinnedEventIds: ['$long-ago'],
      messages: [],
    })

    await user.click(screen.getByRole('button', { name: /1 pinned message/ }))
    expect(screen.getByText(/not in the part of the conversation that is loaded/))
      .toBeInTheDocument()
    // Nothing to go to, so nothing offers to.
    expect(screen.queryByRole('button', { name: /Go to the pinned message/ })).toBeNull()
  })

  it('offers no unpinning to somebody the room would refuse', async () => {
    const { user } = renderWithMatrix(<PinnedMessages />, {
      pinnedEventIds: ['$pinned'],
      messages: [pinned],
      canPinMessages: false,
    })

    await user.click(screen.getByRole('button', { name: /1 pinned message/ }))
    expect(screen.queryByRole('button', { name: /Unpin/ })).toBeNull()
  })

  it('unpins the message it was asked about', async () => {
    const { matrix, user } = renderWithMatrix(<PinnedMessages />, {
      pinnedEventIds: ['$pinned'],
      messages: [pinned],
      canPinMessages: true,
    })

    await user.click(screen.getByRole('button', { name: /1 pinned message/ }))
    await user.click(screen.getByRole('button', { name: 'Unpin the message from Bob' }))

    expect(matrix.togglePinned).toHaveBeenCalledWith('$pinned')
  })
})

describe('the pinned strip in German', () => {
  afterEach(async () => {
    await activateLanguage('en', document.documentElement)
  })

  it('counts in German, and names whose message a button goes to', async () => {
    await activateLanguage('de', document.documentElement)
    const { user } = renderWithMatrix(<PinnedMessages />, {
      pinnedEventIds: ['$pinned', '$gone'],
      messages: [pinned],
    })
    await user.click(screen.getByRole('button', { name: /2 angeheftete Nachrichten/ }))
    const list = screen.getByRole('dialog', { name: 'Angeheftete Nachrichten' })
    expect(
      within(list).getByRole('button', { name: `Zur angehefteten Nachricht von ${pinned.senderDisplayName}` }),
    ).toBeInTheDocument()
    expect(within(list).getByText('Diese Nachricht liegt nicht im geladenen Teil der Unterhaltung.')).toBeInTheDocument()
  })
})
