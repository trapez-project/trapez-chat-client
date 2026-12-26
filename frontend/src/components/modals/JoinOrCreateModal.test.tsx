// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import JoinOrCreateModal from './JoinOrCreateModal'
import type { DirectoryListing, PublicRoom } from '../../types/matrix'

/**
 * The one moment a channel's mode is decided.
 *
 * It cannot be changed afterwards, so what this dialogue sends is what the
 * channel is for the rest of its life.
 */

type OnCreate = (
  name: string,
  topic: string | undefined,
  isPublic: boolean,
  federate: boolean,
  encrypted: boolean,
) => Promise<DirectoryListing | null>

async function openCreateTab(
  onCreate: ReturnType<typeof vi.fn<OnCreate>> = vi.fn<OnCreate>(async () => null),
) {
  const user = userEvent.setup()
  const onClose = vi.fn()
  render(
    <JoinOrCreateModal
      onClose={onClose}
      onCreate={onCreate}
      onList={vi.fn(async () => 'listed' as const)}
      onJoin={vi.fn(async () => {})}
      fetchPublicRooms={vi.fn(async () => [])}
    />,
  )
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Create Channel' })).toBeInTheDocument())
  await user.click(screen.getByRole('tab', { name: 'Create Channel' }))
  return { user, onCreate, onClose }
}

function openBrowseTab(rooms: PublicRoom[], onList = vi.fn(async (): Promise<DirectoryListing> => 'listed')) {
  const user = userEvent.setup()
  const fetchPublicRooms = vi.fn(async () => rooms)
  render(
    <JoinOrCreateModal
      onClose={vi.fn()}
      onCreate={vi.fn(async () => null)}
      onList={onList}
      onJoin={vi.fn(async () => {})}
      fetchPublicRooms={fetchPublicRooms}
    />,
  )
  return { user, onList, fetchPublicRooms }
}

const general: PublicRoom = {
  roomId: '!g:example.org',
  name: 'general',
  memberCount: 1,
  alreadyJoined: true,
  unlisted: true,
  canList: true,
}

async function createPublic(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(screen.getByLabelText(/channel name/i), name)
  await user.click(screen.getByRole('switch', { name: 'Public channel' }))
  await user.click(screen.getByRole('button', { name: 'Create Channel' }))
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

describe('a public channel the server will not list', () => {
  it('says so instead of closing, because closing would suggest everybody can find it', async () => {
    const { user, onClose } = await openCreateTab(vi.fn<OnCreate>(async () => 'not-allowed'))
    await createPublic(user, 'town')

    expect(await screen.findByText('#town is ready, but it is not listed')).toBeInTheDocument()
    expect(screen.getByText(/only people you invite will find it/i)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('tells a failure from a refusal, because a failure may mend itself', async () => {
    const { user } = await openCreateTab(vi.fn<OnCreate>(async () => 'failed'))
    await createPublic(user, 'town')

    expect(await screen.findByText(/try again from Browse Channels/i)).toBeInTheDocument()
    expect(screen.queryByText(/your administrator/i)).not.toBeInTheDocument()
  })

  it('closes as before when the channel was listed', async () => {
    const { user, onClose } = await openCreateTab(vi.fn<OnCreate>(async () => 'listed'))
    await createPublic(user, 'town')

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('closes as before for a private channel, which was never offered for listing', async () => {
    const { user, onClose } = await openCreateTab()
    await user.type(screen.getByLabelText(/channel name/i), 'secret')
    await user.click(screen.getByRole('button', { name: 'Create Channel' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('explains a taken address instead of passing the server\'s words on', async () => {
    // The phone's side of the same story: the channel exists, this list
    // cannot show it, and making it again fails on its address.
    const taken = Object.assign(new Error('Room alias already taken'), { errcode: 'M_ROOM_IN_USE' })
    const { user } = await openCreateTab(vi.fn<OnCreate>(async () => { throw taken }))
    await createPublic(user, 'general')

    expect(
      await screen.findByText(/#general already exists on this server, but it is not listed/),
    ).toBeInTheDocument()
    expect(screen.queryByText('Room alias already taken')).not.toBeInTheDocument()
  })
})

describe('an unlisted channel in the list', () => {
  it('says that others cannot find it, and offers to list it', async () => {
    openBrowseTab([general])

    expect(await screen.findByText(/not listed, so others cannot find it here/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'List general in Browse Channels' })).toBeInTheDocument()
  })

  it('offers listing only to somebody the server would let do it', async () => {
    openBrowseTab([{ ...general, canList: false }])

    expect(await screen.findByText(/not listed/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^List / })).not.toBeInTheDocument()
  })

  it('lists it and fetches the list again, which then has it from the directory', async () => {
    const { user, onList, fetchPublicRooms } = openBrowseTab([general])

    await user.click(await screen.findByRole('button', { name: 'List general in Browse Channels' }))

    expect(onList).toHaveBeenCalledWith('!g:example.org')
    await waitFor(() => expect(fetchPublicRooms).toHaveBeenCalledTimes(2))
  })

  it('says so when the server will not let it be listed', async () => {
    const { user } = openBrowseTab([general], vi.fn(async (): Promise<DirectoryListing> => 'not-allowed'))

    await user.click(await screen.findByRole('button', { name: 'List general in Browse Channels' }))

    expect(await screen.findByRole('status')).toHaveTextContent(/does not let channels be listed/)
  })

  it('marks nothing on a channel the directory already has', async () => {
    openBrowseTab([{ roomId: '!a:example.org', name: 'town', memberCount: 4, alreadyJoined: false }])

    expect(await screen.findByText('town')).toBeInTheDocument()
    expect(screen.queryByText(/not listed/)).not.toBeInTheDocument()
  })
})
