// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'
import { render as renderBare, screen, waitFor } from '@testing-library/react'
import { WithI18n } from '../../test/matrix'
import { activateLanguage } from '../../i18n/activate'
import userEvent from '@testing-library/user-event'
import JoinOrCreateModal from './JoinOrCreateModal'
import type { CreatedChannel, DirectoryListing, ListedOrClosed, PublicRoom } from '../../types/matrix'
import { matrixError } from '../../test/matrixError'

const render = (ui: ReactElement) => renderBare(ui, { wrapper: WithI18n })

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
) => Promise<CreatedChannel | null>
type OnRetry = (roomId: string) => Promise<ListedOrClosed>

/** What creating a public channel answered, for `onCreate` to resolve with. */
function created(listing: DirectoryListing, isPublic = listing !== 'not-allowed'): CreatedChannel {
  return { roomId: '!new:example.org', listing, isPublic }
}

async function openCreateTab(
  onCreate: ReturnType<typeof vi.fn<OnCreate>> = vi.fn<OnCreate>(async () => null),
  onRetryListing: ReturnType<typeof vi.fn<OnRetry>> =
    vi.fn<OnRetry>(async () => ({ listing: 'listed', isPublic: true })),
) {
  const user = userEvent.setup()
  const onClose = vi.fn()
  render(
    <JoinOrCreateModal
      onClose={onClose}
      onCreate={onCreate}
      onList={vi.fn(async () => 'listed' as const)}
      onRetryListing={onRetryListing}
      onJoin={vi.fn(async () => {})}
      fetchPublicRooms={vi.fn(async () => [])}
    />,
  )
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Create Channel' })).toBeInTheDocument())
  await user.click(screen.getByRole('tab', { name: 'Create Channel' }))
  return { user, onCreate, onClose, onRetryListing }
}

function openBrowseTab(rooms: PublicRoom[], onList = vi.fn(async (): Promise<DirectoryListing> => 'listed')) {
  const user = userEvent.setup()
  const fetchPublicRooms = vi.fn(async () => rooms)
  render(
    <JoinOrCreateModal
      onClose={vi.fn()}
      onCreate={vi.fn(async () => null)}
      onList={onList}
      onRetryListing={vi.fn(async () => ({ listing: 'listed' as const, isPublic: true }))}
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
  it('says it is invite-only now, instead of closing as if everybody could find it', async () => {
    const { user, onClose } = await openCreateTab(vi.fn<OnCreate>(async () => created('not-allowed')))
    await createPublic(user, 'town')

    expect(await screen.findByText('#town is invite-only')).toBeInTheDocument()
    expect(screen.getByText(/only be a hidden one/)).toBeInTheDocument()
    expect(screen.getByText(/lets in only the people you invite/)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('says that it is not encrypted, since nobody would guess so of an invite-only channel', async () => {
    // Created public, so created without encryption; now closed. Somebody
    // reading "invite-only" would assume the rest of a private channel.
    const { user } = await openCreateTab(vi.fn<OnCreate>(async () => created('not-allowed')))
    await createPublic(user, 'town')

    expect(await screen.findByText(/It is not encrypted/)).toBeInTheDocument()
    expect(screen.getByText(/create a private channel instead/)).toBeInTheDocument()
  })

  it('offers no second try at a refusal, which would only be refused again', async () => {
    const { user } = await openCreateTab(vi.fn<OnCreate>(async () => created('not-allowed')))
    await createPublic(user, 'town')

    await screen.findByText('#town is invite-only')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('says so plainly when the server would not close it either', async () => {
    const { user } = await openCreateTab(vi.fn<OnCreate>(async () => created('not-allowed', true)))
    await createPublic(user, 'town')

    expect(await screen.findByText('#town is ready, but it is not listed')).toBeInTheDocument()
    expect(screen.getByText(/nobody can find it/)).toBeInTheDocument()
    expect(screen.queryByText(/invite-only$/)).not.toBeInTheDocument()
  })
})

describe('a public channel whose listing failed', () => {
  it('stays public and offers to try again, because a failure may mend itself', async () => {
    const { user } = await openCreateTab(vi.fn<OnCreate>(async () => created('failed')))
    await createPublic(user, 'town')

    expect(await screen.findByText('#town is ready, but it is not listed yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText(/invite-only/)).not.toBeInTheDocument()
  })

  it('says it is listed when the second try works', async () => {
    const { user, onRetryListing, onClose } =
      await openCreateTab(vi.fn<OnCreate>(async () => created('failed')))
    await createPublic(user, 'town')
    await user.click(await screen.findByRole('button', { name: 'Try again' }))

    expect(onRetryListing).toHaveBeenCalledWith('!new:example.org')
    expect(await screen.findByText('#town is listed in Browse Channels')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('says it is invite-only when the second try is refused', async () => {
    const { user } = await openCreateTab(
      vi.fn<OnCreate>(async () => created('failed')),
      vi.fn<OnRetry>(async () => ({ listing: 'not-allowed', isPublic: false })),
    )
    await createPublic(user, 'town')
    await user.click(await screen.findByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('#town is invite-only')).toBeInTheDocument()
  })

  it('keeps offering a try while it keeps failing', async () => {
    const { user } = await openCreateTab(
      vi.fn<OnCreate>(async () => created('failed')),
      vi.fn<OnRetry>(async () => ({ listing: 'failed', isPublic: true })),
    )
    await createPublic(user, 'town')
    await user.click(await screen.findByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeEnabled()
    expect(screen.getByText('#town is ready, but it is not listed yet')).toBeInTheDocument()
  })
})

describe('creating a channel that needs no word afterwards', () => {
  it('closes as before when the channel was listed', async () => {
    const { user, onClose } = await openCreateTab(vi.fn<OnCreate>(async () => created('listed')))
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

describe('joining from the list', () => {
  it('says why on the row when the server refuses, instead of the button quietly turning back', async () => {
    const user = userEvent.setup()
    const onJoin = vi.fn(async () => {
      throw matrixError('M_FORBIDDEN', 'You are not invited to this room.')
    })
    render(
      <JoinOrCreateModal
        onClose={vi.fn()}
        onCreate={vi.fn(async () => null)}
        onList={vi.fn(async () => 'listed' as const)}
        onRetryListing={vi.fn(async () => ({ listing: 'listed' as const, isPublic: true }))}
        onJoin={onJoin}
        fetchPublicRooms={vi.fn(async () => [
          { roomId: '!t:example.org', name: 'town', memberCount: 4, alreadyJoined: false },
        ])}
      />,
    )

    await user.click(await screen.findByRole('button', { name: 'Join town' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This channel takes members by invitation only.')
    expect(screen.queryByText(/MatrixError|M_FORBIDDEN/)).not.toBeInTheDocument()
  })
})


describe('in German', () => {
  afterEach(async () => {
    await activateLanguage('en', document.documentElement)
  })

  it('says "Sie", and names the tabs, the count and the switches in German', async () => {
    await activateLanguage('de', document.documentElement)
    const { user } = openBrowseTab([general])
    expect(await screen.findByText(/1 Mitglied/)).toHaveTextContent('nicht eingetragen, daher finden andere ihn hier nicht')
    expect(screen.getByRole('button', { name: 'general unter „Kanäle durchsuchen“ eintragen' })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Kanal erstellen' }))
    await user.type(screen.getByLabelText('Kanalname'), 'general')
    expect(screen.getByText(
      'Einen Kanal „#general“ gibt es schon, und Sie sind Mitglied – wechseln Sie in der Seitenleiste dorthin.',
    )).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Ende-zu-Ende-verschlüsselt' })).toBeChecked()
  })

  it('says "du" in the informal variant', async () => {
    await activateLanguage('de-x-informal', document.documentElement)
    const { user } = openBrowseTab([general])
    await screen.findByText(/1 Mitglied/)
    await user.click(screen.getByRole('tab', { name: 'Kanal erstellen' }))
    await user.type(screen.getByLabelText('Kanalname'), 'general')
    expect(screen.getByText(
      'Einen Kanal „#general“ gibt es schon, und du bist Mitglied – wechsle in der Seitenleiste dorthin.',
    )).toBeInTheDocument()
  })
})
