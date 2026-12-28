// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithMatrix, aRoom } from '../test/matrix'
import UrlPreview from './UrlPreview'

let previewsEnabled = true
let adminDomains: string[] = []
vi.mock('../appConfig', () => ({
  getAppConfig: async () => ({ urlPreview: { enabled: previewsEnabled, encryptedRoomDomains: adminDomains } }),
}))

/**
 * The preview is fetched by the homeserver, which is what keeps a reader's
 * address away from the far site. In an encrypted room that same request
 * would hand the server a link out of a conversation it cannot read.
 */
describe('the link preview', () => {
  const room = aRoom({ name: 'general' })

  it('asks the homeserver in a room the homeserver can already read', async () => {
    const { matrix } = renderWithMatrix(<UrlPreview url="https://example.org/a" />, {
      rooms: [room],
      currentRoomId: room.roomId,
    })

    await waitFor(() => expect(matrix.fetchUrlPreview).toHaveBeenCalledWith('https://example.org/a'))
  })

  it('asks nobody anything in an encrypted room until somebody presses the button', async () => {
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { matrix } = renderWithMatrix(<UrlPreview url="https://example.org/b" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })

    // Waited on rather than asserted at once: the configuration is read in an
    // effect, and a test that checks before it runs passes whatever happens.
    expect(await screen.findByRole('button', { name: 'Show a preview of example.org' })).toBeInTheDocument()
    expect(screen.getByText(/Your server fetches it, and sees the link/)).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('asks the server for that one link when somebody presses it in an encrypted room', async () => {
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { matrix, user } = renderWithMatrix(<UrlPreview url="https://example.org/pressed" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'The pressed page' }),
    })

    await user.click(await screen.findByRole('button', { name: /Show a preview/ }))

    expect(await screen.findByText('The pressed page')).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).toHaveBeenCalledExactlyOnceWith('https://example.org/pressed')
  })

  it('says so when a link somebody asked about has no preview', async () => {
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { user } = renderWithMatrix(<UrlPreview url="https://example.org/nothing" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue(null),
    })

    await user.click(await screen.findByRole('button', { name: /Show a preview/ }))

    expect(await screen.findByText('There is no preview for this link.')).toBeInTheDocument()
  })

  it('asks first in an encrypted room even when the preview is already in memory', async () => {
    // Found on the test instance: a link posted in an open channel and then
    // in an encrypted one previewed in both, because the second read it from
    // memory. The text came from memory; the picture did not. It is fetched
    // from the homeserver whenever it is drawn, and the homeserver made it
    // for this very link — so drawing it told the server what the encrypted
    // message linked to.
    const url = 'https://example.org/known'
    const open = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [room],
      currentRoomId: room.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'Known page' }),
    })
    expect(await screen.findByText('Known page')).toBeInTheDocument()
    open.unmount()

    const secret = aRoom({ name: 'secret', encrypted: true })
    const encrypted = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })
    await encrypted.user.click(await screen.findByRole('button', { name: /Show a preview/ }))

    // After the press, memory still spares the server the second question.
    expect(await screen.findByText('Known page')).toBeInTheDocument()
    expect(encrypted.matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('does not ask again about a link already pressed for in the same room', async () => {
    const url = 'https://example.org/pressed-once'
    const secret = aRoom({ name: 'secret', encrypted: true })
    const options = {
      rooms: [secret],
      currentRoomId: secret.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'Pressed once' }),
    }
    const first = renderWithMatrix(<UrlPreview url={url} />, options)
    await first.user.click(await screen.findByRole('button', { name: /Show a preview/ }))
    expect(await screen.findByText('Pressed once')).toBeInTheDocument()
    first.unmount()

    // Walking out of the channel and back draws the bubble afresh.
    renderWithMatrix(<UrlPreview url={url} />, options)
    expect(await screen.findByText('Pressed once')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show a preview/ })).not.toBeInTheDocument()
  })

  it('asks again in another encrypted room, because the press was about one conversation', async () => {
    const url = 'https://example.org/elsewhere'
    const one = aRoom({ name: 'one', encrypted: true })
    const first = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [one],
      currentRoomId: one.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'Elsewhere' }),
    })
    await first.user.click(await screen.findByRole('button', { name: /Show a preview/ }))
    expect(await screen.findByText('Elsewhere')).toBeInTheDocument()
    first.unmount()

    const other = aRoom({ name: 'other', encrypted: true })
    renderWithMatrix(<UrlPreview url={url} />, { rooms: [other], currentRoomId: other.roomId })
    expect(await screen.findByRole('button', { name: /Show a preview/ })).toBeInTheDocument()
    expect(screen.queryByText('Elsewhere')).not.toBeInTheDocument()
  })

  it('offers nothing when the administrator turned previews off', async () => {
    // The button would be a promise the server will not keep.
    previewsEnabled = false
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { container, matrix } = renderWithMatrix(<UrlPreview url="https://example.org/off" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })

    await waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
    previewsEnabled = true
  })

  it("previews a link without asking when the administrator's list covers its domain", async () => {
    adminDomains = ['example.com']
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { matrix } = renderWithMatrix(<UrlPreview url="https://intranet.example.com/page" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'The intranet' }),
    })

    expect(await screen.findByText('The intranet')).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).toHaveBeenCalledExactlyOnceWith('https://intranet.example.com/page')
    expect(screen.queryByRole('button', { name: /Show a preview/ })).not.toBeInTheDocument()
    adminDomains = []
  })

  it("previews a link without asking when the person's own list covers it", async () => {
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { matrix } = renderWithMatrix(<UrlPreview url="https://www.github.com/org/repo" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
      previewDomains: ['github.com'],
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'org/repo' }),
    })

    expect(await screen.findByText('org/repo')).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).toHaveBeenCalledOnce()
  })

  it('still asks for a domain no list covers', async () => {
    adminDomains = ['intranet.example.com']
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { matrix } = renderWithMatrix(<UrlPreview url="https://example.com/elsewhere" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
      previewDomains: ['github.com'],
    })

    expect(await screen.findByRole('button', { name: 'Show a preview of example.com' })).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
    adminDomains = []
  })

  it("puts the link's domain on the person's list in one press", async () => {
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { matrix, user } = renderWithMatrix(<UrlPreview url="https://www.codeberg.org/x" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })

    await user.click(await screen.findByRole('button', { name: 'Always show previews from codeberg.org' }))

    expect(matrix.addPreviewDomain).toHaveBeenCalledExactlyOnceWith('codeberg.org')
    // Adding to the list is not asking for this one link: the preview comes
    // when the list does, not before.
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('says so when the domain could not be added', async () => {
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { user } = renderWithMatrix(<UrlPreview url="https://codeberg.org/y" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
      // A refusal with nothing in it worth showing a person.
      addPreviewDomain: vi.fn().mockRejectedValue({ httpStatus: 400 }),
    })

    await user.click(await screen.findByRole('button', { name: /Always show previews/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('codeberg.org could not be added to your list. Try again.')
  })

  it('shows a preview fetched once again from memory, without asking a second time', async () => {
    // Read from the cache while rendering, not copied into state by an
    // effect: the second bubble with the same link must still show it.
    const url = 'https://example.org/cached'
    const first = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [room],
      currentRoomId: room.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'Example page' }),
    })
    expect(await screen.findByText('Example page')).toBeInTheDocument()
    first.unmount()

    const second = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [room],
      currentRoomId: room.roomId,
    })
    expect(await screen.findByText('Example page')).toBeInTheDocument()
    expect(second.matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })
})
