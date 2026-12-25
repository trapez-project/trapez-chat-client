// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import JoinOrCreateModal from './JoinOrCreateModal'

/**
 * The one moment a channel's mode is decided.
 *
 * It cannot be changed afterwards, so what this dialogue sends is what the
 * channel is for the rest of its life.
 */

async function openCreateTab(onCreate = vi.fn(async () => {})) {
  const user = userEvent.setup()
  render(
    <JoinOrCreateModal
      onClose={vi.fn()}
      onCreate={onCreate}
      onJoin={vi.fn(async () => {})}
      fetchPublicRooms={vi.fn(async () => [])}
    />,
  )
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Create Channel' })).toBeInTheDocument())
  await user.click(screen.getByRole('tab', { name: 'Create Channel' }))
  return { user, onCreate }
}

describe('creating a channel', () => {
  it('offers encryption for a private channel, already on', async () => {
    await openCreateTab()

    expect(screen.getByRole('switch', { name: 'End-to-end encrypted' })).toBeChecked()
  })

  it('creates it encrypted', async () => {
    const { user, onCreate } = await openCreateTab()

    await user.type(screen.getByLabelText(/channel name/i), 'secret')
    await user.click(screen.getByRole('button', { name: 'Create Channel' }))

    expect(onCreate).toHaveBeenCalledWith('secret', undefined, false, true, true)
  })

  it('lets somebody trade confidentiality for search, on purpose', async () => {
    const { user, onCreate } = await openCreateTab()

    await user.type(screen.getByLabelText(/channel name/i), 'notes')
    await user.click(screen.getByRole('switch', { name: 'End-to-end encrypted' }))
    await user.click(screen.getByRole('button', { name: 'Create Channel' }))

    expect(onCreate).toHaveBeenCalledWith('notes', undefined, false, true, false)
  })

  it('says what turning it off buys', async () => {
    // Nobody can weigh a switch whose consequence is not written next to it.
    const { user } = await openCreateTab()
    expect(screen.getByText(/cannot read this channel/i)).toBeInTheDocument()

    await user.click(screen.getByRole('switch', { name: 'End-to-end encrypted' }))

    expect(screen.getByText(/searching it works/i)).toBeInTheDocument()
  })

  it('does not offer encryption for a public channel, and does not use it', async () => {
    // It would protect nothing from the people a public channel lets in,
    // and cost search for all of them.
    const { user, onCreate } = await openCreateTab()

    await user.click(screen.getByRole('switch', { name: 'Public channel' }))
    expect(screen.queryByRole('switch', { name: 'End-to-end encrypted' })).not.toBeInTheDocument()

    await user.type(screen.getByLabelText(/channel name/i), 'general')
    await user.click(screen.getByRole('button', { name: 'Create Channel' }))

    expect(onCreate).toHaveBeenCalledWith('general', undefined, true, true, false)
  })
})
