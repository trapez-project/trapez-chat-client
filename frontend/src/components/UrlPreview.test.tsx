// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithMatrix, aRoom } from '../test/matrix'
import { activateLanguage } from '../i18n/activate'
import UrlPreview from './UrlPreview'
import { encryptAttachment } from '@trapez-project/matrix-core'

// The pictures of previews that came with a message are files like any other,
// fetched through the session worker; each test that needs one answers it.
const authedFetch = vi.fn(async (_url: string) => new Response(null, { status: 404 }))
vi.mock('../matrix/sessionWorker', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../matrix/sessionWorker')>()),
  authedFetch: (url: string) => authedFetch(url),
}))

let previewsEnabled = true
let openRooms: 'ask' | 'automatic' = 'ask'
let adminDomains: string[] = []
vi.mock('../appConfig', () => ({
  getAppConfig: async () => ({ urlPreview: { enabled: previewsEnabled, openRooms, domains: adminDomains } }),
}))

/**
 * The preview is fetched by the homeserver, which is what keeps a reader's
 * address away from the far site. Fetching it still tells the site that its
 * link was shared here, so it waits for somebody to ask — and in an
 * encrypted room the same request would also hand the server a link out of
 * a conversation it cannot read.
 */
describe('the link preview', () => {
  const room = aRoom({ name: 'general' })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks first in a room the homeserver can read, too', async () => {
    const { matrix } = renderWithMatrix(<UrlPreview url="https://example.org/a" />, {
      rooms: [room],
      currentRoomId: room.roomId,
    })

    expect(await screen.findByRole('button', { name: 'Show a preview of example.org' })).toBeInTheDocument()
    // The cost there is the far site's, and the button says so — not the
    // server's, which reads the room anyway.
    expect(screen.getByText('Your server fetches it, so the site learns that its link was shared here.')).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('fetches by itself in an open room when the administrator set it so', async () => {
    openRooms = 'automatic'
    const { matrix } = renderWithMatrix(<UrlPreview url="https://example.org/auto" />, {
      rooms: [room],
      currentRoomId: room.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'Automatic' }),
    })

    expect(await screen.findByText('Automatic')).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).toHaveBeenCalledExactlyOnceWith('https://example.org/auto')
    // Fetched fresh, so there is nothing to say about when.
    expect(screen.queryByText(/not asked again/)).not.toBeInTheDocument()
    openRooms = 'ask'
  })

  it('still asks in an encrypted room when the administrator made open rooms automatic', async () => {
    openRooms = 'automatic'
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { matrix } = renderWithMatrix(<UrlPreview url="https://example.org/still" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })

    expect(await screen.findByRole('button', { name: /Show a preview/ })).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
    openRooms = 'ask'
  })

  it('asks the server for that one link when somebody presses it in an open room', async () => {
    const { matrix, user } = renderWithMatrix(<UrlPreview url="https://example.org/open-press" />, {
      rooms: [room],
      currentRoomId: room.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'Asked for' }),
    })

    await user.click(await screen.findByRole('button', { name: /Show a preview/ }))

    expect(await screen.findByText('Asked for')).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).toHaveBeenCalledExactlyOnceWith('https://example.org/open-press')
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
    await open.user.click(await screen.findByRole('button', { name: /Show a preview/ }))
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

  it("previews a listed domain without asking in an open room as well", async () => {
    adminDomains = ['example.com']
    const { matrix } = renderWithMatrix(<UrlPreview url="https://wiki.example.com/start" />, {
      rooms: [room],
      currentRoomId: room.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'The wiki' }),
    })

    expect(await screen.findByText('The wiki')).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).toHaveBeenCalledOnce()
    adminDomains = []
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

  it('shows a preview this page already has in another open room, saying when it was loaded', async () => {
    // Read from the cache while rendering, not copied into state by an
    // effect: the second bubble with the same link must still show it.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 10, 13) })
    const url = 'https://example.org/cached'
    const first = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [room],
      currentRoomId: room.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'Example page' }),
    })
    await first.user.click(await screen.findByRole('button', { name: /Show a preview/ }))
    expect(await screen.findByText('Example page')).toBeInTheDocument()
    // Fetched on request, just now: nothing to explain.
    expect(screen.queryByText(/not asked again/)).not.toBeInTheDocument()
    first.unmount()

    const elsewhere = aRoom({ name: 'random' })
    const second = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [elsewhere],
      currentRoomId: elsewhere.roomId,
    })
    expect(await screen.findByText('Example page')).toBeInTheDocument()
    // The clock as the browser writes it: 10:13, or 10:13 AM.
    expect(screen.getByText(/^Loaded at 10:13( AM)?\. The site was not asked again\.$/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show a preview/ })).not.toBeInTheDocument()
    expect(second.matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })
})

describe('the link preview in German', () => {
  afterEach(async () => {
    await activateLanguage('en', document.documentElement)
  })

  it('asks in German, says "Sie" formally and "du" informally', async () => {
    await activateLanguage('de', document.documentElement)
    const secret = aRoom({ name: 'geheim', encrypted: true })
    const formal = renderWithMatrix(<UrlPreview url="https://example.org/de" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })
    expect(await screen.findByRole('button', { name: 'Vorschau von example.org anzeigen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vorschauen von example.org immer anzeigen' })).toBeInTheDocument()
    expect(screen.getByText('Ihr Server ruft sie ab und sieht dafür den Link.')).toBeInTheDocument()
    formal.unmount()

    await activateLanguage('de-x-informal', document.documentElement)
    renderWithMatrix(<UrlPreview url="https://example.org/du" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })
    expect(await screen.findByText('Dein Server ruft sie ab und sieht dafür den Link.')).toBeInTheDocument()
    // Addresses nobody, so it comes from the formal catalog.
    expect(screen.getByRole('button', { name: 'Vorschau von example.org anzeigen' })).toBeInTheDocument()
  })
})

/**
 * A preview that came with the message. Its sender's server fetched it, once;
 * this one is asked nothing. And it says what the sender says the page is,
 * which is why the card names the link's own site and the person behind it.
 */
describe('a preview that came with the message', () => {
  const room = aRoom({ name: 'general' })
  const inRoom = { rooms: [room], currentRoomId: room.roomId }

  afterEach(() => {
    previewsEnabled = true
    authedFetch.mockReset()
  })

  it('is shown at once, and nothing is fetched or asked', async () => {
    const { matrix } = renderWithMatrix(
      <UrlPreview
        url="https://github.com/trapez-project"
        carried={[{ matchedUrl: 'https://github.com/trapez-project', title: 'Trapez', description: 'A chat' }]}
        sender="Fred"
      />,
      inRoom,
    )

    expect(await screen.findByRole('link', { name: 'Trapez' })).toHaveAttribute('href', 'https://github.com/trapez-project')
    expect(screen.getByText('A chat')).toBeInTheDocument()
    expect(screen.getByText('Preview sent by Fred.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show a preview/ })).toBeNull()
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('is shown where this server fetches no previews, since nothing asks it to', async () => {
    previewsEnabled = false
    renderWithMatrix(
      <UrlPreview url="https://example.org/" carried={[{ matchedUrl: 'https://example.org/', title: 'Example' }]} sender="Fred" />,
      inRoom,
    )
    expect(await screen.findByRole('link', { name: 'Example' })).toBeInTheDocument()
  })

  it('names the link\'s own site, whatever the card claims', async () => {
    // A sender can write any title on any link. The site's name under it
    // is the one thing on the card the sender cannot choose.
    renderWithMatrix(
      <UrlPreview
        url="https://login.evil.example/bank"
        carried={[{ matchedUrl: 'https://login.evil.example/bank', title: 'Your bank — sign in', description: 'mybank.example' }]}
        sender="Mallory"
      />,
      inRoom,
    )

    expect(await screen.findByText('login.evil.example')).toBeInTheDocument()
    expect(screen.getByText('Preview sent by Mallory.')).toBeInTheDocument()
  })

  it('shows nothing, and asks nothing, when the sender removed the preview', async () => {
    const { matrix } = renderWithMatrix(<UrlPreview url="https://example.org/" carried={[]} sender="Fred" />, inRoom)

    await waitFor(() => expect(screen.queryByRole('button')).toBeNull())
    expect(screen.queryByRole('link')).toBeNull()
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('does not put a card under a link it was not sent for', async () => {
    renderWithMatrix(
      <UrlPreview url="https://example.org/real" carried={[{ matchedUrl: 'https://example.org/other', title: 'Somewhere else' }]} />,
      inRoom,
    )
    await waitFor(() => expect(screen.queryByText('Somewhere else')).toBeNull())
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('opens a picture that came encrypted', async () => {
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 5, 6, 7, 8])
    const { data, file } = await encryptAttachment(picture)
    authedFetch.mockImplementation(async (url: string) =>
      url.includes('preview-picture') ? new Response(data) : new Response(null, { status: 404 }))
    const created: Blob[] = []
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      created.push(blob as Blob)
      return 'blob:preview-1'
    })

    const { container } = renderWithMatrix(
      <UrlPreview
        url="https://example.org/"
        carried={[{
          matchedUrl: 'https://example.org/',
          title: 'Example',
          imageEncryption: { ...file, url: 'mxc://example.org/preview-picture' },
          imageType: 'image/png',
        }]}
        sender="Fred"
      />,
      inRoom,
    )

    await waitFor(() => expect(container.querySelector('img')).toHaveAttribute('src', 'blob:preview-1'))
    expect([...new Uint8Array(await created[0].arrayBuffer())]).toEqual([...picture])
    createObjectURL.mockRestore()
  })
})

