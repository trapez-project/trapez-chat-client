// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'
import { render as renderBare, screen, waitFor } from '@testing-library/react'
import { WithI18n } from '../../test/matrix'
import { activateLanguage } from '../../i18n/activate'
import userEvent from '@testing-library/user-event'
import type { HistoryOptions } from '../../types/matrix'
import InviteModal from './InviteModal'
import { matrixError } from '../../test/matrixError'

const render = (ui: ReactElement) => renderBare(ui, { wrapper: WithI18n })

/**
 * The invitation, and what it hands over.
 *
 * In an encrypted channel the keys to the past travel only if this client
 * sends them with the invitation, so the answer given here decides what a
 * newcomer can read. Everywhere else there is nothing to decide and the
 * dialogue says so instead of asking.
 */

const ENCRYPTED: HistoryOptions = {
  choice: 'everything',
  mayChange: true,
  reach: 'past-and-future',
  blocker: null,
}

function open(over: Partial<HistoryOptions> | null = {}) {
  const onInvite = vi.fn(async () => {})
  const options = over === null ? null : { ...ENCRYPTED, ...over }
  render(
    <InviteModal
      onClose={vi.fn()}
      onInvite={onInvite}
      loadHistoryOptions={async () => options}
    />,
  )
  return { user: userEvent.setup(), onInvite }
}

describe('asking about the past', () => {
  it('offers the two answers in an encrypted channel', async () => {
    open()

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /Everything that was said before them/ }))
        .toBeInTheDocument(),
    )
    expect(screen.getByRole('radio', { name: /Only what is said once they are in/ }))
      .toBeInTheDocument()
  })

  it('starts on what the channel already does', async () => {
    open({ choice: 'from-join' })

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /Only what is said once they are in/ }))
        .toBeChecked(),
    )
  })

  it('states the fact, and asks nothing, in a channel the server can read', async () => {
    open({ reach: 'future-only' })

    await waitFor(() => expect(screen.getByText(/not encrypted/)).toBeInTheDocument())
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('asks nothing on a device that could not carry out the answer', async () => {
    open({ blocker: 'device-not-verified' })

    await waitFor(() => expect(screen.getByText(/not verified/)).toBeInTheDocument())
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('still invites when the channel is not known yet', async () => {
    const { user, onInvite } = open(null)

    await user.type(screen.getByLabelText('Who to invite'), 'bob')
    await user.click(screen.getByRole('button', { name: 'Send invite' }))

    await waitFor(() => expect(onInvite).toHaveBeenCalledWith('bob', undefined))
  })
})

describe('what the invitation carries', () => {
  it('passes the changed answer along', async () => {
    const { user, onInvite } = open()
    await waitFor(() => expect(screen.getAllByRole('radio')).toHaveLength(2))

    await user.click(screen.getByRole('radio', { name: /Only what is said once they are in/ }))
    await user.type(screen.getByLabelText('Who to invite'), 'bob')
    await user.click(screen.getByRole('button', { name: 'Send invite' }))

    await waitFor(() => expect(onInvite).toHaveBeenCalledWith('bob', 'from-join'))
  })

  it('leaves the channel\'s rule alone when the answer was not changed', async () => {
    // Writing the same value again would announce a change in everybody's
    // timeline on an occasion when nothing changed.
    const { user, onInvite } = open()
    await waitFor(() => expect(screen.getAllByRole('radio')).toHaveLength(2))

    await user.type(screen.getByLabelText('Who to invite'), 'bob')
    await user.click(screen.getByRole('button', { name: 'Send invite' }))

    await waitFor(() => expect(onInvite).toHaveBeenCalledWith('bob', undefined))
  })

  it('warns that part of the past is out of reach, in a channel that was closed', async () => {
    open({ choice: 'from-join' })

    await waitFor(() =>
      expect(screen.getByText(/never kept to be passed on/)).toBeInTheDocument(),
    )
  })

  it('reports a refused invitation rather than claiming it was sent', async () => {
    const onInvite = vi.fn(async () => { throw matrixError('M_FORBIDDEN', 'You don\'t have permission to invite users') })
    render(
      <InviteModal onClose={vi.fn()} onInvite={onInvite} loadHistoryOptions={async () => ENCRYPTED} />,
    )
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Who to invite'), 'bob')
    await user.click(screen.getByRole('button', { name: 'Send invite' }))

    await waitFor(() =>
      expect(screen.getByText('You are not allowed to invite people to this channel.')).toBeInTheDocument(),
    )
    expect(screen.queryByText(/MatrixError|M_FORBIDDEN/)).not.toBeInTheDocument()
    expect(screen.queryByText('Invitation sent!')).not.toBeInTheDocument()
  })
})

describe('in German', () => {
  afterEach(async () => {
    await activateLanguage('en', document.documentElement)
  })

  it('asks the question, and gives both answers, in German', async () => {
    await activateLanguage('de', document.documentElement)
    open({ choice: 'from-join' })
    expect(await screen.findByRole('radio', { name: /Nur, was nach dem Beitritt gesagt wird/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Alles, was vor dem Beitritt gesagt wurde/ })).toBeInTheDocument()
    expect(screen.getByText('Was darf die Person von diesem Kanal lesen?')).toBeInTheDocument()
    expect(screen.getByText(/bleibt in jedem Fall unlesbar/)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Wen einladen?' })).toBeInTheDocument()
  })
})
