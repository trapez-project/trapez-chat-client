// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SearchPanel from './SearchPanel'
import { aRoom, renderWithMatrix } from '../test/matrix'
import type { SearchHit } from '../types/matrix'
import { matrixError } from '../test/matrixError'
import { activateLanguage } from '../i18n/activate'
import { parseMessageLink } from '../utils/permalink'

afterEach(async () => {
  await activateLanguage('en', document.documentElement)
  window.history.replaceState(null, '', window.location.pathname)
})

/**
 * The search panel, against the fake Matrix context.
 *
 * What is worth checking here is the gap between the form and the library:
 * which rooms and senders the panel asks about, and what it does with an
 * answer that is incomplete. The searching itself has its own tests in
 * `@trapez-project/matrix-core` and is not repeated.
 */

function aHit(overrides: Partial<SearchHit> = {}): SearchHit {
  return {
    eventId: '$found:example.org',
    roomId: '!general:example.org',
    sender: '@bob:example.org',
    senderDisplayName: 'Bob',
    body: 'the quarterly report is late',
    timestamp: 1_700_000_000_000,
    rank: 1,
    ...overrides,
  }
}

function outcome(overrides: Record<string, unknown> = {}) {
  return { hits: [], count: 0, source: 'server', unsearchableRoomIds: [], ...overrides }
}

function open(overrides = {}) {
  const onClose = vi.fn()
  const result = renderWithMatrix(<SearchPanel onClose={onClose} />, {
    rooms: [aRoom({ name: 'general' })],
    dmRooms: [aRoom({ name: 'Bob' })],
    ...overrides,
  })
  return { ...result, onClose }
}

describe('SearchPanel', () => {
  it('asks the homeserver for what was typed', async () => {
    const searchMessages = vi.fn().mockResolvedValue(outcome({ hits: [aHit()], count: 1 }))
    const { user } = open({ searchMessages })

    await user.type(screen.getByLabelText('Search messages'), 'quarterly')
    await user.click(screen.getByRole('button', { name: 'Search' }))

    expect(searchMessages).toHaveBeenCalledWith({
      term: 'quarterly',
      roomIds: undefined,
      senders: undefined,
    })
    expect(await screen.findByText('the quarterly report is late')).toBeInTheDocument()
  })

  it('searches at once for what quick access handed over', async () => {
    // Ctrl+K, a word, Enter: that was asking for a search, so it runs.
    const searchMessages = vi.fn().mockResolvedValue(outcome({ hits: [aHit()], count: 1 }))
    renderWithMatrix(<SearchPanel onClose={vi.fn()} initialTerm="quarterly" />, { searchMessages })

    expect(screen.getByLabelText('Search messages')).toHaveValue('quarterly')
    expect(await screen.findByText('the quarterly report is late')).toBeInTheDocument()
    expect(searchMessages).toHaveBeenCalledTimes(1)
    expect(searchMessages).toHaveBeenCalledWith({ term: 'quarterly', roomIds: undefined, senders: undefined })
  })

  it('passes the room and the sender on as filters', async () => {
    const searchMessages = vi.fn().mockResolvedValue(outcome())
    const { user } = open({ searchMessages })

    await user.type(screen.getByLabelText('Search messages'), 'quarterly')
    await user.selectOptions(screen.getByLabelText('In'), '!general:example.org')
    // Typed as a bare name, the way somebody who knows their colleague and
    // not the Matrix identifier scheme would type it.
    await user.type(screen.getByLabelText('From'), 'bob')
    await user.click(screen.getByRole('button', { name: 'Search' }))

    expect(searchMessages).toHaveBeenCalledWith({
      term: 'quarterly',
      roomIds: ['!general:example.org'],
      senders: ['@bob:example.org'],
    })
  })

  it('opens a result at the message, the way a link to it does', async () => {
    // Not just the room: a hit is usually further back than the room has
    // loaded. The link to the message has the whole way there, and the
    // permalink opener follows it (opening the room is its first step).
    const searchMessages = vi.fn().mockResolvedValue(outcome({ hits: [aHit()], count: 1 }))
    const { user, onClose } = open({ searchMessages })

    await user.type(screen.getByLabelText('Search messages'), 'quarterly')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await user.click(await screen.findByText('the quarterly report is late'))

    expect(onClose).toHaveBeenCalled()
    expect(parseMessageLink(window.location.hash)).toEqual({
      roomId: '!general:example.org',
      eventId: '$found:example.org',
    })
  })

  it('says when the answer is incomplete rather than showing an empty list', async () => {
    // The M3 case: a homeserver cannot index ciphertext, so a server-side
    // search through an encrypted room finds nothing and says nothing. An
    // empty list would read as "nobody ever said that".
    const searchMessages = vi.fn().mockResolvedValue(
      outcome({ unsearchableRoomIds: ['!secret:example.org'] }),
    )
    const { user } = open({ searchMessages })

    await user.type(screen.getByLabelText('Search messages'), 'quarterly')
    await user.click(screen.getByRole('button', { name: 'Search' }))

    expect(
      await screen.findByText(/1 encrypted conversation was not searched: the server cannot read it\./),
    ).toBeInTheDocument()
  })

  it('counts them in German, with the noun agreeing', async () => {
    await activateLanguage('de', document.documentElement)
    const searchMessages = vi.fn().mockResolvedValue(
      outcome({ unsearchableRoomIds: ['!a:example.org', '!b:example.org'] }),
    )
    const { user } = open({ searchMessages })

    await user.type(screen.getByLabelText('Nachrichten durchsuchen'), 'Quartal')
    await user.click(screen.getByRole('button', { name: 'Suchen' }))

    expect(
      await screen.findByText(/2 verschlüsselte Unterhaltungen wurden nicht durchsucht/),
    ).toBeInTheDocument()
  })

  it('reports a homeserver that will not search', async () => {
    const searchMessages = vi.fn().mockRejectedValue(matrixError('M_UNRECOGNIZED', 'Unrecognized request', 404))
    const { user } = open({ searchMessages })

    await user.type(screen.getByLabelText('Search messages'), 'quarterly')
    await user.click(screen.getByRole('button', { name: 'Search' }))

    expect(await screen.findByText('This server does not offer search.')).toBeInTheDocument()
  })

  it('refuses to search for nothing', async () => {
    const searchMessages = vi.fn().mockResolvedValue(outcome())
    open({ searchMessages })

    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled()
    expect(searchMessages).not.toHaveBeenCalled()
  })

  it('closes on Escape', async () => {
    const { user, onClose } = open()

    await user.keyboard('{Escape}')

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
})
