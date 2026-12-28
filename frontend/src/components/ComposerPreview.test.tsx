// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { aRoom, renderWithMatrix } from '../test/matrix'
import MessageInput from './MessageInput'

let previewsEnabled = true
let openRooms: 'ask' | 'automatic' = 'ask'
let domains: string[] = []
vi.mock('../appConfig', () => ({
  getAppConfig: async () => ({ urlPreview: { enabled: previewsEnabled, openRooms, domains } }),
}))

/**
 * A preview chosen before the message goes. The sender's server visits the
 * page only when the sender asks — in every room and for every domain, even
 * where links under a message preview by themselves.
 */
describe('a preview in the message box', () => {
  const open = aRoom({ name: 'general' })
  const vault = aRoom({ name: 'vault', encrypted: true })

  afterEach(() => {
    previewsEnabled = true
    openRooms = 'ask'
    domains = []
  })

  function setup(room = open, fetched: unknown = { title: 'The agenda', description: 'Tuesday' }) {
    const onSend = vi.fn().mockResolvedValue(undefined)
    const rendered = renderWithMatrix(<MessageInput onSend={onSend} previews placeholder="Message" />, {
      rooms: [open, vault],
      currentRoomId: room.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue(fetched),
    })
    return { onSend, ...rendered, box: screen.getByRole('textbox', { name: 'Message' }) }
  }

  it('offers a preview of the link, and asks for nothing until the sender presses', async () => {
    const { matrix, user, box } = setup()
    await user.type(box, 'The agenda: https://example.org/agenda')

    expect(await screen.findByRole('button', { name: 'Add a preview of example.org' })).toBeInTheDocument()
    expect(screen.getByText('Your server fetches it once, and it goes along with the message.')).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('says, in an encrypted room, that the server sees the link and the preview is encrypted', async () => {
    const { user, box } = setup(vault)
    await user.type(box, 'https://example.org/report')

    expect(await screen.findByText('Your server fetches it once, and sees the link to do so. It is encrypted with the message.')).toBeInTheDocument()
  })

  it('fetches it when asked, shows it, and sends it with the message', async () => {
    const { matrix, user, box, onSend } = setup()
    await user.type(box, 'The agenda: https://example.org/agenda')
    await user.click(await screen.findByRole('button', { name: 'Add a preview of example.org' }))

    expect(await screen.findByRole('link', { name: 'The agenda' })).toBeInTheDocument()
    expect(screen.getByText('Goes along with the message.')).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).toHaveBeenCalledExactlyOnceWith('https://example.org/agenda')

    await user.type(box, '{Enter}')
    expect(onSend).toHaveBeenCalledWith('The agenda: https://example.org/agenda', {
      url: 'https://example.org/agenda',
      result: { title: 'The agenda', description: 'Tuesday' },
    })
    // The next message starts with nothing chosen.
    await waitFor(() => expect(screen.queryByRole('link', { name: 'The agenda' })).toBeNull())
  })

  it('sends the word "none" once the sender removed it, and can bring it back', async () => {
    const { user, box, onSend } = setup()
    await user.type(box, 'https://example.org/agenda')
    await user.click(await screen.findByRole('button', { name: 'Add a preview of example.org' }))
    await user.click(await screen.findByRole('button', { name: 'Remove the preview' }))

    expect(screen.getByText(/The message goes without a preview\./)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add it again' }))
    expect(await screen.findByRole('link', { name: 'The agenda' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove the preview' }))

    await user.type(box, '{Enter}')
    expect(onSend).toHaveBeenCalledWith('https://example.org/agenda', { url: 'https://example.org/agenda', removed: true })
  })

  it('sends nothing about previews when nobody asked for one, so readers may still ask', async () => {
    const { user, box, onSend } = setup()
    await user.type(box, 'https://example.org/agenda{Enter}')
    expect(onSend).toHaveBeenCalledWith('https://example.org/agenda')
  })

  it('still asks in an open room the administrator set to preview by itself', async () => {
    openRooms = 'automatic'
    const { matrix, user, box } = setup()
    await user.type(box, 'https://example.org/agenda')

    expect(await screen.findByRole('button', { name: 'Add a preview of example.org' })).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('still asks for a domain on the list, and in an encrypted room', async () => {
    domains = ['example.org']
    openRooms = 'automatic'
    const { matrix, user, box } = setup(vault)
    await user.type(box, 'https://example.org/report')

    expect(await screen.findByRole('button', { name: 'Add a preview of example.org' })).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('fetches once for the link as it stands when asked, not for every letter before', async () => {
    const { matrix, user, box } = setup()
    await user.type(box, 'https://example.org/agenda')
    await user.click(await screen.findByRole('button', { name: 'Add a preview of example.org' }))

    expect(await screen.findByRole('link', { name: 'The agenda' })).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).toHaveBeenCalledExactlyOnceWith('https://example.org/agenda')
  })

  it('says so when the page has no preview, and sends none', async () => {
    const { user, box, onSend } = setup(open, null)
    await user.type(box, 'https://example.org/bare')
    await user.click(await screen.findByRole('button', { name: 'Add a preview of example.org' }))

    expect(await screen.findByText('There is no preview for this link.')).toBeInTheDocument()
    await user.type(box, '{Enter}')
    expect(onSend).toHaveBeenCalledWith('https://example.org/bare')
  })

  it('offers nothing where this server fetches no previews', async () => {
    previewsEnabled = false
    const { user, box } = setup()
    await user.type(box, 'https://example.org/agenda')
    await waitFor(() => expect(screen.queryByRole('button', { name: /Add a preview/ })).toBeNull())
  })

  it('offers nothing without a link', async () => {
    const { user, box } = setup()
    await user.type(box, 'no link here')
    await waitFor(() => expect(screen.queryByRole('button', { name: /Add a preview/ })).toBeNull())
  })
})
