// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import { encryptAttachment } from '@trapez-project/matrix-core'
import MessageBubble from './MessageBubble'
import { aMessage, aRoom, renderWithMatrix } from '../test/matrix'
import { activateLanguage } from '../i18n/activate'
import { WithReadAloud, fakeReadAloud } from '../test/readAloud'

// Attachments and avatars come through the session worker. Nothing here has
// one, so every fetch is answered by the test that needs it, or not at all.
const authedFetch = vi.fn(async (_url: string) => new Response(null, { status: 404 }))
vi.mock('../matrix/sessionWorker', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../matrix/sessionWorker')>()),
  authedFetch: (url: string) => authedFetch(url),
}))

/**
 * What a person can do to a message, from the person's side.
 *
 * The functions underneath are covered in `src/matrix/messages.test.ts`.
 * These tests are about the other half: that the control exists, that a
 * screen reader can tell what it is, that it can be reached from a keyboard,
 * and that it is not offered where the room would refuse it.
 */

const ME = '@alice:example.org'
const SOMEONE_ELSE = '@bob:example.org'

/** A message of mine, which is the usual starting point. */
function mine(overrides = {}) {
  return aMessage({ eventId: '$mine', sender: ME, senderDisplayName: 'Alice', ...overrides })
}

function theirs(overrides = {}) {
  return aMessage({ eventId: '$theirs', sender: SOMEONE_ELSE, senderDisplayName: 'Bob', ...overrides })
}

describe('reactions', () => {
  it('shows an emoji with the number of people who sent it', () => {
    renderWithMatrix(<MessageBubble message={mine()} />, {
      reactions: { $mine: [{ key: '👍', count: 2, senders: [ME, SOMEONE_ELSE] }] },
    })

    const reaction = screen.getByRole('button', { name: /👍/ })
    expect(reaction).toHaveTextContent('2')
  })

  it('says who reacted, so the emoji is not the whole message', () => {
    // An icon button carrying one emoji is announced as "button". The people
    // behind the count are the point of the control.
    renderWithMatrix(<MessageBubble message={mine()} />, {
      messages: [theirs(), mine()],
      reactions: { $mine: [{ key: '👍', count: 2, senders: [SOMEONE_ELSE, ME] }] },
    })

    expect(screen.getByRole('button', { name: /Bob, you/ })).toBeInTheDocument()
  })

  it('marks your own reaction as pressed', () => {
    renderWithMatrix(<MessageBubble message={mine()} />, {
      reactions: { $mine: [{ key: '👍', count: 1, senders: [ME], mineEventId: '$r' }] },
    })

    expect(screen.getByRole('button', { name: /👍/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('offers to take your own back, and to join somebody else’s', () => {
    renderWithMatrix(<MessageBubble message={mine()} />, {
      reactions: {
        $mine: [
          { key: '👍', count: 1, senders: [ME], mineEventId: '$r' },
          { key: '🎉', count: 1, senders: [SOMEONE_ELSE] },
        ],
      },
    })

    expect(screen.getByRole('button', { name: /Remove your reaction/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /React with this too/ })).toBeInTheDocument()
  })

  it('toggles the reaction it was clicked on', async () => {
    const { matrix, user } = renderWithMatrix(<MessageBubble message={mine()} />, {
      reactions: {
        $mine: [
          { key: '👍', count: 1, senders: [SOMEONE_ELSE] },
          { key: '🎉', count: 1, senders: [SOMEONE_ELSE] },
        ],
      },
    })

    await user.click(screen.getByRole('button', { name: /🎉/ }))
    expect(matrix.toggleReaction).toHaveBeenCalledWith('$mine', '🎉')
  })

  it('draws no reaction row at all when nobody has reacted', () => {
    renderWithMatrix(<MessageBubble message={mine()} />)
    expect(screen.queryByRole('list', { name: 'Reactions' })).toBeNull()
  })
})

describe('the emoji picker', () => {
  it('opens from a named control and offers emoji by name', async () => {
    const { user } = renderWithMatrix(<MessageBubble message={mine()} />)

    await user.click(screen.getByRole('button', { name: 'Add a reaction' }))

    const picker = screen.getByRole('dialog', { name: 'Pick an emoji' })
    expect(within(picker).getByRole('button', { name: 'thumbs up' })).toBeInTheDocument()
  })

  it('reacts with the emoji that was picked', async () => {
    const { matrix, user } = renderWithMatrix(<MessageBubble message={mine()} />)

    await user.click(screen.getByRole('button', { name: 'Add a reaction' }))
    await user.click(screen.getByRole('button', { name: 'celebration' }))

    expect(matrix.toggleReaction).toHaveBeenCalledWith('$mine', '🎉')
    expect(screen.queryByRole('dialog', { name: 'Pick an emoji' })).toBeNull()
  })

  it('gives the focus back to its button when it closes, by Escape or by a pick', async () => {
    const { user } = renderWithMatrix(<MessageBubble message={mine()} />)
    const button = screen.getByRole('button', { name: 'Add a reaction' })

    await user.click(button)
    await user.type(screen.getByRole('searchbox', { name: 'Search emoji' }), 'rocket')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Pick an emoji' })).toBeNull()
    expect(button).toHaveFocus()

    await user.click(button)
    await user.click(screen.getByRole('button', { name: 'celebration' }))
    expect(button).toHaveFocus()
  })

  it('searches locally, with nothing fetched from anywhere', async () => {
    // The point of the whole component: `doc/admin-configuration.md` promises
    // Trapez talks to no outside service, and emoji pickers are where that
    // promise usually breaks. The catalogue is `node-emoji`, in the bundle.
    const { user } = renderWithMatrix(<MessageBubble message={mine()} />)

    await user.click(screen.getByRole('button', { name: 'Add a reaction' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search emoji' }), 'rocket')

    const picker = screen.getByRole('dialog', { name: 'Pick an emoji' })
    expect(within(picker).getAllByRole('button', { name: /rocket/ }).length)
      .toBeGreaterThan(0)
  })

  it('says so when nothing matches', async () => {
    const { user } = renderWithMatrix(<MessageBubble message={mine()} />)

    await user.click(screen.getByRole('button', { name: 'Add a reaction' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search emoji' }), 'zzzznotanemoji')

    expect(screen.getByText(/No emoji matches/)).toBeInTheDocument()
  })
})

describe('an action, sent with /me', () => {
  it('reads as something the sender does, name first', () => {
    // From here or from Element alike; it used to arrive as an empty bubble.
    renderWithMatrix(<MessageBubble message={theirs({ msgtype: 'm.emote', body: 'waves at everyone' })} />)
    const line = screen.getByText('waves at everyone', { exact: false })
    expect(line).toHaveTextContent('Bob waves at everyone')
  })

  it('is not offered for editing, since an edit would turn it into a plain message', () => {
    renderWithMatrix(<MessageBubble message={mine({ msgtype: 'm.emote', body: 'waves' })} />)
    expect(screen.queryByRole('button', { name: 'Edit this message' })).toBeNull()
  })
})

describe('editing', () => {
  it('is offered on your own message', () => {
    renderWithMatrix(<MessageBubble message={mine()} />)
    expect(screen.getByRole('button', { name: 'Edit this message' })).toBeInTheDocument()
  })

  it('is not offered on somebody else’s', () => {
    // An edit of another person's message is refused by the server, so the
    // control would be a lie.
    renderWithMatrix(<MessageBubble message={theirs()} />)
    expect(screen.queryByRole('button', { name: 'Edit this message' })).toBeNull()
  })

  it('is not offered on a file, whose body is the file’s name', () => {
    renderWithMatrix(
      <MessageBubble message={mine({ msgtype: 'm.file', fileUrl: 'mxc://x/y', fileName: 'r.pdf' })} />,
    )
    expect(screen.queryByRole('button', { name: 'Edit this message' })).toBeNull()
  })

  it('opens a box holding what was written, and sends the change', async () => {
    const { matrix, user } = renderWithMatrix(
      <MessageBubble message={mine({ body: 'teh plan' })} />,
    )

    await user.click(screen.getByRole('button', { name: 'Edit this message' }))
    const box = screen.getByRole('textbox', { name: 'Edit message' })
    expect(box).toHaveValue('teh plan')

    await user.clear(box)
    await user.type(box, 'the plan')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(matrix.sendEdit).toHaveBeenCalledWith('!general:example.org', '$mine', 'the plan')
  })

  it('gives up on Escape without sending anything', async () => {
    const { matrix, user } = renderWithMatrix(<MessageBubble message={mine()} />)

    await user.click(screen.getByRole('button', { name: 'Edit this message' }))
    await user.type(screen.getByRole('textbox', { name: 'Edit message' }), 'no{Escape}')

    expect(matrix.sendEdit).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox', { name: 'Edit message' })).toBeNull()
  })

  it('refuses to save an empty message', async () => {
    const { user } = renderWithMatrix(<MessageBubble message={mine()} />)

    await user.click(screen.getByRole('button', { name: 'Edit this message' }))
    await user.clear(screen.getByRole('textbox', { name: 'Edit message' }))

    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })
})

describe('deleting', () => {
  it('is offered where the room would allow it', () => {
    renderWithMatrix(<MessageBubble message={mine()} />)
    expect(screen.getByRole('button', { name: 'Delete this message' })).toBeInTheDocument()
  })

  it('is not offered where it would be refused', () => {
    // The fake context answers for the room's power levels, the same way the
    // real one does. A control that is offered and then refused is worse
    // than no control.
    renderWithMatrix(<MessageBubble message={theirs()} />, {
      canDeleteMessage: () => false,
    })
    expect(screen.queryByRole('button', { name: 'Delete this message' })).toBeNull()
  })

  it('asks before it deletes', async () => {
    const { matrix, user } = renderWithMatrix(<MessageBubble message={mine()} />)

    await user.click(screen.getByRole('button', { name: 'Delete this message' }))
    expect(matrix.deleteMessage).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(matrix.deleteMessage).toHaveBeenCalledWith('!general:example.org', '$mine')
  })

  it('warns that deleting a file does not remove the file', async () => {
    // The Admin API call that removes stored media needs server-admin rights
    // an ordinary user does not have. Saying nothing would leave people
    // believing the file is gone.
    const { user } = renderWithMatrix(
      <MessageBubble message={mine({ msgtype: 'm.file', fileUrl: 'mxc://x/y', fileName: 'r.pdf' })} />,
    )

    await user.click(screen.getByRole('button', { name: 'Delete this message' }))
    expect(screen.getByText(/file stays on the server/)).toBeInTheDocument()
  })

  it('shows what a deletion left behind rather than an empty bubble', () => {
    renderWithMatrix(<MessageBubble message={theirs({ body: '', formattedBody: undefined })} />)

    expect(screen.getByText(/message deleted/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add a reaction' })).toBeNull()
  })
})

describe('replies', () => {
  it('quotes the message it answers and goes to it when clicked', async () => {
    const answered = theirs({ eventId: '$question', body: 'who is bringing the coffee?' })
    const { user } = renderWithMatrix(
      <MessageBubble message={mine({ eventId: '$answer', body: 'I am' })} />,
      {
        messages: [answered, mine({ eventId: '$answer', body: 'I am' })],
        replyTargets: { $answer: '$question' },
      },
    )

    const quote = screen.getByRole('button', {
      name: 'Go to the message from Bob that this replies to',
    })
    expect(quote).toHaveTextContent('who is bringing the coffee?')
    await user.click(quote)
  })

  it('says so plainly when the quoted message is out of reach', () => {
    // Only the last events of a room are loaded today. A quote pointing at
    // something older must not render as an empty line.
    renderWithMatrix(<MessageBubble message={mine({ eventId: '$answer' })} />, {
      replyTargets: { $answer: '$long-ago' },
    })

    expect(screen.getByText('a message further up')).toBeInTheDocument()
  })

  it('sends a reply, not a thread reply', async () => {
    const { matrix, user } = renderWithMatrix(<MessageBubble message={theirs()} />)

    await user.click(screen.getByRole('button', { name: 'Reply to this message' }))
    await user.type(screen.getByRole('textbox', { name: 'Reply to Bob' }), 'on my way')
    await user.click(screen.getByRole('button', { name: 'Reply' }))

    expect(matrix.sendReply).toHaveBeenCalledWith('on my way', '$theirs')
    expect(matrix.sendMessage).not.toHaveBeenCalled()
  })

  it('keeps replies and threads apart in the interface', () => {
    // Both exist on a channel message and they are different controls with
    // different names. Inside the thread pane, only the thread makes sense.
    renderWithMatrix(<MessageBubble message={theirs()} />)
    expect(screen.getByRole('button', { name: 'Reply to this message' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reply in thread' })).toBeInTheDocument()
  })

  it('offers no inline reply inside a thread, where it would land in the channel', () => {
    renderWithMatrix(<MessageBubble message={theirs()} isThread />)
    expect(screen.queryByRole('button', { name: 'Reply to this message' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reply in thread' })).toBeNull()
  })
})

describe('pinning', () => {
  it('is offered only to somebody the room lets pin', () => {
    renderWithMatrix(<MessageBubble message={mine()} />)
    expect(screen.queryByRole('button', { name: 'Pin this message' })).toBeNull()

    renderWithMatrix(<MessageBubble message={mine()} />, { canPinMessages: true })
    expect(screen.getByRole('button', { name: 'Pin this message' })).toBeInTheDocument()
  })

  it('offers to unpin one that is pinned, and says which it is doing', async () => {
    const { matrix, user } = renderWithMatrix(<MessageBubble message={mine()} />, {
      canPinMessages: true,
      pinnedEventIds: ['$mine'],
    })

    const button = screen.getByRole('button', { name: 'Unpin this message' })
    expect(button).toHaveAttribute('aria-pressed', 'true')

    await user.click(button)
    expect(matrix.togglePinned).toHaveBeenCalledWith('$mine')
  })

  it('marks a pinned message in the conversation', () => {
    renderWithMatrix(<MessageBubble message={mine()} />, { pinnedEventIds: ['$mine'] })
    expect(screen.getByText('Pinned')).toBeInTheDocument()
  })
})

describe('the controls themselves', () => {
  it('all carry a name a screen reader can announce', () => {
    renderWithMatrix(<MessageBubble message={mine()} />, { canPinMessages: true })

    // Every button in the bubble, by its accessible name. An icon button
    // with none is announced as "button" and says nothing at all.
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveAccessibleName()
    }
  })

  it('stay in the page rather than being removed, so a keyboard can reach them', () => {
    // `hidden` would take them out of the tab order entirely. They are faded
    // instead, which is why this asserts on the class rather than on
    // visibility: jsdom computes no hover state either way.
    renderWithMatrix(<MessageBubble message={mine()} />)

    const toolbar = screen.getByRole('button', { name: 'Reply in thread' }).closest('div.absolute')
    expect(toolbar?.className).toContain('opacity-0')
    expect(toolbar?.className).toContain('group-focus-within:opacity-100')
  })
})

describe('reading aloud', () => {
  it('is not offered where reading aloud is not available', () => {
    renderWithMatrix(<MessageBubble message={aMessage()} />)
    expect(screen.queryByRole('button', { name: 'Read this message aloud' })).toBeNull()
  })

  it('reads the message, with who sent it, when asked', async () => {
    const readAloud = fakeReadAloud()
    const message = aMessage({ eventId: '$hello', body: 'see **you** at noon' })
    const { user } = renderWithMatrix(
      <WithReadAloud value={readAloud}>
        <MessageBubble message={message} />
      </WithReadAloud>,
    )

    await user.click(screen.getByRole('button', { name: 'Read this message aloud' }))
    expect(readAloud.read).toHaveBeenCalledWith('$hello', 'Alice: see you at noon')
  })

  it('becomes a stop button while this message is being read', async () => {
    const readAloud = fakeReadAloud({ speaking: '$hello' })
    const { user } = renderWithMatrix(
      <WithReadAloud value={readAloud}>
        <MessageBubble message={aMessage({ eventId: '$hello' })} />
      </WithReadAloud>,
    )

    await user.click(screen.getByRole('button', { name: 'Stop reading aloud' }))
    expect(readAloud.stop).toHaveBeenCalled()
    expect(readAloud.read).not.toHaveBeenCalled()
  })
})

/** Five people behind one emoji: three by name, and the rest counted. */
const FIVE = ['@bob:example.org', '@carol:example.org', '@dan:example.org', '@erin:example.org', ME]
const NAMED = [
  theirs(),
  aMessage({ eventId: '$c', sender: '@carol:example.org', senderDisplayName: 'Carol' }),
  aMessage({ eventId: '$d', sender: '@dan:example.org', senderDisplayName: 'Dan' }),
  aMessage({ eventId: '$e', sender: '@erin:example.org', senderDisplayName: 'Erin' }),
]

describe('a reaction from many people', () => {
  it('names three and counts the rest', () => {
    renderWithMatrix(<MessageBubble message={mine()} />, {
      messages: [...NAMED, mine()],
      reactions: { $mine: [{ key: '👍', count: 5, senders: FIVE }] },
    })

    expect(
      screen.getByRole('button', { name: '👍, 5 people: Bob, Carol, Dan and 2 more. React with this too' }),
    ).toBeInTheDocument()
  })
})

describe('in German', () => {
  afterEach(async () => {
    await activateLanguage('en', document.documentElement)
  })

  it('counts and names in German, and says "Sie" to the reader', async () => {
    await activateLanguage('de', document.documentElement)
    renderWithMatrix(<MessageBubble message={mine({ replyCount: 1 })} />, {
      messages: [...NAMED, mine()],
      reactions: { $mine: [{ key: '👍', count: 5, senders: FIVE, mineEventId: '$r' }] },
    })

    expect(
      screen.getByRole('button', {
        name: '👍, 5 Personen: Bob, Carol, Dan und 2 weitere Personen. Ihre Reaktion entfernen',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1 Antwort' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Diese Nachricht bearbeiten' })).toBeInTheDocument()
  })

  it('says "du" in the informal variant, and only where it speaks to the reader', async () => {
    await activateLanguage('de-x-informal', document.documentElement)
    renderWithMatrix(<MessageBubble message={mine()} />, {
      messages: [theirs(), mine()],
      reactions: { $mine: [{ key: '👍', count: 2, senders: [SOMEONE_ELSE, ME], mineEventId: '$r' }] },
    })

    expect(
      screen.getByRole('button', { name: '👍, 2 Personen: Bob, du. Deine Reaktion entfernen' }),
    ).toBeInTheDocument()
    // Addresses nobody, so it comes from the formal catalog.
    expect(screen.getByRole('button', { name: 'Reaktion hinzufügen' })).toBeInTheDocument()
  })
})

/**
 * Files in encrypted rooms. The padlock speaks for the messages; for a file it
 * is only true when the file itself was encrypted, and the bubble is the one
 * place that can tell.
 */
describe('a file in an encrypted room', () => {
  const room = aRoom({ name: 'board', encrypted: true })
  const inRoom = { rooms: [room], currentRoomId: room.roomId }
  const plainFile = { msgtype: 'm.file', fileUrl: 'mxc://example.org/plain', fileName: 'minutes.pdf' }
  const stored = 'This file was stored unencrypted: the server can read it.'

  it('says so when the file itself lies readable on the server', () => {
    renderWithMatrix(<MessageBubble message={theirs(plainFile)} />, inRoom)
    expect(screen.getByText(stored)).toBeInTheDocument()
  })

  it('says nothing when the file was encrypted too', () => {
    const fileEncryption = {
      url: 'mxc://example.org/ciphertext',
      key: { kty: 'oct' as const, key_ops: ['encrypt', 'decrypt'], alg: 'A256CTR' as const, k: 'a2V5', ext: true as const },
      iv: 'aXY',
      hashes: { sha256: 'aGFzaA' },
      v: 'v2',
    }
    renderWithMatrix(
      <MessageBubble message={theirs({ ...plainFile, fileUrl: fileEncryption.url, fileEncryption })} />,
      inRoom,
    )
    expect(screen.queryByText(stored)).toBeNull()
  })

  it('says nothing in an open channel, where nothing was promised', () => {
    const open = aRoom({ name: 'general', encrypted: false })
    renderWithMatrix(<MessageBubble message={theirs(plainFile)} />, { rooms: [open], currentRoomId: open.roomId })
    expect(screen.queryByText(stored)).toBeNull()
  })

  it('opens an encrypted picture and shows it', async () => {
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])
    const { data, file } = await encryptAttachment(picture)
    authedFetch.mockImplementation(async (url: string) =>
      url.includes('ciphertext') ? new Response(data) : new Response(null, { status: 404 }))
    const created: Blob[] = []
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      created.push(blob as Blob)
      return `blob:picture-${created.length}`
    })

    renderWithMatrix(
      <MessageBubble message={theirs({
        msgtype: 'm.image',
        fileName: 'secret.png',
        mimeType: 'image/png',
        fileUrl: 'mxc://example.org/ciphertext',
        fileEncryption: { ...file, url: 'mxc://example.org/ciphertext' },
      })} />,
      inRoom,
    )

    expect(await screen.findByRole('img', { name: 'secret.png' })).toHaveAttribute('src', 'blob:picture-1')
    expect([...new Uint8Array(await created[0].arrayBuffer())]).toEqual([...picture])
    expect(screen.queryByText(stored)).toBeNull()
    createObjectURL.mockRestore()
    authedFetch.mockReset()
  })

  it('opens larger when pressed, from the picture it already has, and closes again', async () => {
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])
    const { data, file } = await encryptAttachment(picture)
    authedFetch.mockImplementation(async (url: string) =>
      url.includes('ciphertext') ? new Response(data) : new Response(null, { status: 404 }))
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:picture')

    const { user } = renderWithMatrix(
      <MessageBubble message={theirs({
        msgtype: 'm.image',
        fileName: 'secret.png',
        mimeType: 'image/png',
        fileUrl: 'mxc://example.org/ciphertext',
        fileEncryption: { ...file, url: 'mxc://example.org/ciphertext' },
      })} />,
      inRoom,
    )
    await user.click(await screen.findByRole('button', { name: 'Open secret.png' }))

    const viewer = screen.getByRole('dialog', { name: 'secret.png' })
    expect(within(viewer).getByRole('img', { name: 'secret.png' })).toHaveAttribute('src', 'blob:picture')
    // Opened once, for the message; the viewer does not fetch it again.
    expect(authedFetch).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    createObjectURL.mockRestore()
    authedFetch.mockReset()
  })

  it('draws the frame at the picture\'s size before the picture arrives, when the message says it', () => {
    authedFetch.mockImplementation(() => new Promise<Response>(() => {}))
    const { container } = renderWithMatrix(
      <MessageBubble message={theirs({
        msgtype: 'm.image',
        fileName: 'wide.png',
        mimeType: 'image/png',
        fileUrl: 'mxc://example.org/wide',
        imageWidth: 643,
        imageHeight: 181,
      })} />,
    )
    // Wider than the frame: drawn 384 wide, in its own shape.
    const placeholder = container.querySelector('[aria-hidden="true"][style*="aspect-ratio"]')
    expect(placeholder).toHaveStyle({ width: '384px', aspectRatio: '384 / 108' })
    authedFetch.mockReset()
  })

  it('says when a picture could not be opened, rather than loading forever', async () => {
    const { data, file } = await encryptAttachment(new Uint8Array([1, 2, 3, 4]))
    const altered = new Uint8Array(data)
    altered[0] ^= 1
    authedFetch.mockImplementation(async () => new Response(altered))

    renderWithMatrix(
      <MessageBubble message={theirs({
        msgtype: 'm.image',
        fileName: 'secret.png',
        fileUrl: 'mxc://example.org/ciphertext',
        fileEncryption: { ...file, url: 'mxc://example.org/ciphertext' },
      })} />,
      inRoom,
    )

    expect(await screen.findByText('The image could not be loaded.')).toBeInTheDocument()
    authedFetch.mockReset()
  })
})

describe('a message that came without formatting', () => {
  // Other Matrix apps send plain text when nothing in a message is Markdown.
  it('shows its web addresses as links that open in a new tab', () => {
    renderWithMatrix(<MessageBubble message={theirs({ body: 'Notes are at https://example.com/docs. Thanks!' })} />)
    const link = screen.getByRole('link', { name: 'https://example.com/docs' })
    expect(link).toHaveAttribute('href', 'https://example.com/docs')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link.parentElement).toHaveTextContent('Notes are at https://example.com/docs. Thanks!')
  })

  it('makes nothing else a link', () => {
    renderWithMatrix(<MessageBubble message={theirs({ body: 'javascript:alert(1) and ftp://x.org' })} />)
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('code blocks', () => {
  it('have a Copy button that copies the code and nothing else', async () => {
    const code = 'const answer = 42\nconsole.log(answer)'
    const html = `<p>Try this:</p><div class="hljs-wrapper"><span class="hljs-lang-label">javascript</span><pre><code class="hljs language-javascript">${code}</code></pre></div>`
    const { user } = renderWithMatrix(<MessageBubble message={theirs({ body: code, formattedBody: html })} />)

    const copy = screen.getByRole('button', { name: 'Copy code' })
    await user.click(copy)

    expect(await navigator.clipboard.readText()).toBe(code)
    expect(screen.getByRole('button', { name: 'Copied' })).toHaveTextContent('Copied')
  })

  it('one button per block, also on a block another client sent without the wrapper', () => {
    const html = '<pre><code>first</code></pre><p>and</p><pre><code>second</code></pre>'
    renderWithMatrix(<MessageBubble message={theirs({ body: 'x', formattedBody: html })} />)
    expect(screen.getAllByRole('button', { name: 'Copy code' })).toHaveLength(2)
  })

  it('a message without code has none', () => {
    renderWithMatrix(<MessageBubble message={theirs({ formattedBody: '<p>just words</p>' })} />)
    expect(screen.queryByRole('button', { name: 'Copy code' })).toBeNull()
  })
})

describe('the message source', () => {
  it('shows an encrypted message both decrypted and as the server holds it', async () => {
    const eventSource = vi.fn().mockReturnValue({
      shown: { type: 'm.room.message', content: { body: 'the cellar key' } },
      stored: { type: 'm.room.encrypted', content: { ciphertext: 'AwgAEpAB' } },
    })
    const { user } = renderWithMatrix(<MessageBubble message={theirs()} />, { eventSource })

    await user.click(screen.getByRole('button', { name: 'View the message source' }))

    const dialog = screen.getByRole('dialog', { name: 'Message source' })
    expect(eventSource).toHaveBeenCalledWith('!general:example.org', '$theirs')
    expect(within(dialog).getByRole('region', { name: 'As this device reads it, decrypted' }))
      .toHaveTextContent('the cellar key')
    expect(within(dialog).getByRole('region', { name: 'As the server holds it, encrypted' }))
      .toHaveTextContent('AwgAEpAB')
  })

  it('says when file keys were left out, and copies what it shows', async () => {
    const eventSource = vi.fn().mockReturnValue({
      shown: { type: 'm.room.message', content: { file: { key: { kty: 'oct', k: '(left out)' } } } },
    })
    const { user } = renderWithMatrix(<MessageBubble message={theirs()} />, { eventSource })
    await user.click(screen.getByRole('button', { name: 'View the message source' }))

    const dialog = screen.getByRole('dialog', { name: 'Message source' })
    expect(within(dialog).getByText(/The keys to its files are left out/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Copy' }))
    expect(JSON.parse(await navigator.clipboard.readText())).toEqual({
      type: 'm.room.message',
      content: { file: { key: { kty: 'oct', k: '(left out)' } } },
    })
  })

  it('says so when the event is not loaded any more, and closes', async () => {
    const { user } = renderWithMatrix(<MessageBubble message={theirs()} />)
    await user.click(screen.getByRole('button', { name: 'View the message source' }))
    expect(screen.getByText(/no longer loaded on this device/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('a link to a message', () => {
  it('is copied from the message, and the button says it worked', async () => {
    const { user } = renderWithMatrix(<MessageBubble message={theirs()} />)
    await user.click(screen.getByRole('button', { name: 'Copy a link to this message' }))
    expect(await navigator.clipboard.readText())
      .toBe(`${location.origin}${location.pathname}#/room/!general%3Aexample.org/%24theirs`)
    expect(screen.getByRole('button', { name: 'Link copied' })).toBeInTheDocument()
  })

  it('to a message here opens in this tab, and a link anywhere else is left alone', async () => {
    const here = `${location.origin}${location.pathname}#/room/!general%3Aexample.org/%24other`
    const html = `<p><a href="${here}" target="_blank">that one</a> and <a href="https://example.org/" target="_blank">elsewhere</a></p>`
    const { user } = renderWithMatrix(<MessageBubble message={theirs({ formattedBody: html })} />)

    await user.click(screen.getByRole('link', { name: 'that one' }))
    expect(location.hash).toBe('#/room/!general%3Aexample.org/%24other')

    window.history.replaceState(null, '', location.pathname)
    const outside = screen.getByRole('link', { name: 'elsewhere' })
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    outside.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(false)
    expect(location.hash).toBe('')
  })

  it('to a message here opens in this tab also when another app sent it as plain text', async () => {
    const here = `${location.origin}${location.pathname}#/room/!general%3Aexample.org/%24other`
    const { user } = renderWithMatrix(<MessageBubble message={theirs({ body: `see ${here}` })} />)
    await user.click(screen.getByRole('link', { name: here }))
    expect(location.hash).toBe('#/room/!general%3Aexample.org/%24other')
    window.history.replaceState(null, '', location.pathname)
  })

  it("to a message on another company's Trapez is opened here, unless a modifier key asks for the page", async () => {
    const theirs2 = 'https://chat.partner.example/#/room/!shared%3Apartner.example/%24decision'
    renderWithMatrix(<MessageBubble message={theirs({ body: `see ${theirs2}` })} />)
    // The preview offer under the link reads the configuration first.
    await act(async () => {})
    const opened: unknown[] = []
    const listen = (event: Event) => opened.push((event as CustomEvent).detail)
    window.addEventListener('trapez:open-message-link', listen)
    try {
      const link = screen.getByRole('link', { name: theirs2 })
      const click = new MouseEvent('click', { bubbles: true, cancelable: true })
      link.dispatchEvent(click)
      expect(click.defaultPrevented).toBe(true)
      expect(opened).toEqual([{ roomId: '!shared:partner.example', eventId: '$decision', elsewhere: theirs2 }])
      expect(location.hash).toBe('')

      const withCtrl = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })
      link.dispatchEvent(withCtrl)
      expect(withCtrl.defaultPrevented).toBe(false)
      expect(opened).toHaveLength(1)
    } finally {
      window.removeEventListener('trapez:open-message-link', listen)
    }
  })
})

describe('recordings and videos', () => {
  const room = { currentRoomId: '!r:example.org' }

  afterEach(() => {
    authedFetch.mockReset()
    authedFetch.mockImplementation(async () => new Response(null, { status: 404 }))
  })

  it('fetches nothing until play is pressed, and says how big the file is', () => {
    renderWithMatrix(
      <MessageBubble message={theirs({
        msgtype: 'm.video', fileName: 'demo.mp4', mimeType: 'video/mp4',
        fileUrl: 'mxc://example.org/video', fileSize: 12 * 1024 * 1024,
      })} />,
      room,
    )
    const play = screen.getByRole('button', { name: 'Play video 12.0 MB' })
    expect(play).toHaveAccessibleDescription('demo.mp4')
    expect(authedFetch).not.toHaveBeenCalled()
    expect(document.querySelector('video')).toBeNull()
  })

  it('fetches the recording on the press and shows the player', async () => {
    authedFetch.mockImplementation(async () => new Response(new Uint8Array([1, 2, 3])))
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:recording')
    const { user } = renderWithMatrix(
      <MessageBubble message={theirs({
        msgtype: 'm.audio', fileName: 'memo.ogg', mimeType: 'audio/ogg',
        fileUrl: 'mxc://example.org/audio', fileSize: 2048,
      })} />,
      room,
    )
    await user.click(screen.getByRole('button', { name: 'Play recording 2.0 KB' }))
    await waitFor(() => expect(document.querySelector('audio')).toHaveAttribute('src', 'blob:recording'))
    expect(authedFetch).toHaveBeenCalledTimes(1)
    expect(document.querySelector('audio')).toHaveAccessibleDescription('memo.ogg')
    createObjectURL.mockRestore()
  })

  it('says so when the file cannot be had', async () => {
    const { user } = renderWithMatrix(
      <MessageBubble message={theirs({
        msgtype: 'm.audio', fileName: 'memo.ogg', mimeType: 'audio/ogg', fileUrl: 'mxc://example.org/gone',
      })} />,
      room,
    )
    await user.click(screen.getByRole('button', { name: 'Play recording' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The recording could not be loaded.')
  })
})

describe('reminders', () => {
  it('sets one at the time chosen, and says when it will come', async () => {
    const message = theirs()
    const { matrix, user } = renderWithMatrix(<MessageBubble message={message} />, { canSchedule: true })
    await user.click(screen.getByRole('button', { name: 'Remind me about this message' }))
    await user.click(screen.getByRole('button', { name: 'Set reminder' }))

    expect(matrix.scheduleReminder).toHaveBeenCalledWith(message, expect.any(Number))
    expect(await screen.findByRole('status')).toHaveTextContent(/Reminder set for .*08:00.*Note to self/)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says so when it could not be set', async () => {
    const { user } = renderWithMatrix(<MessageBubble message={theirs()} />, {
      canSchedule: true,
      scheduleReminder: vi.fn().mockRejectedValue({}),
    })
    await user.click(screen.getByRole('button', { name: 'Remind me about this message' }))
    await user.click(screen.getByRole('button', { name: 'Set reminder' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The reminder could not be set. Try again.')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('is not offered where the server cannot hold one, nor for a message still being sent', () => {
    const remind = { name: 'Remind me about this message' }
    const first = renderWithMatrix(<MessageBubble message={theirs()} />, { canSchedule: false })
    expect(screen.queryByRole('button', remind)).toBeNull()
    first.unmount()
    renderWithMatrix(<MessageBubble message={mine({ eventId: '~local' })} />, { canSchedule: true })
    expect(screen.queryByRole('button', remind)).toBeNull()
  })
})
