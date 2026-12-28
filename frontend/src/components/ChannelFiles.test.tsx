// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ChannelFiles from './ChannelFiles'
import { renderWithMatrix } from '../test/matrix'
import { Ctx } from '../context/matrixContextValue'
import { activateLanguage } from '../i18n/activate'
import type { ChannelFile, ChannelFiles as Files } from '../matrix/channelFiles'
import type { MatrixMessage, MatrixRoom } from '../types/matrix'

const room: MatrixRoom = { roomId: '!r:example.org', name: 'general', isSpace: false, memberCount: 3 }

function fileMessage(eventId: string, msgtype: string, fileName: string, extra: Partial<MatrixMessage> = {}): MatrixMessage {
  return {
    eventId,
    roomId: room.roomId,
    sender: '@anna:example.org',
    senderDisplayName: 'Anna',
    body: fileName,
    msgtype,
    timestamp: Date.UTC(2026, 11, 27, 13, 5),
    replyCount: 0,
    fileName,
    fileUrl: `mxc://example.org/${eventId}`,
    ...extra,
  }
}

const PLAN: ChannelFile = { message: fileMessage('$plan', 'm.file', 'plan.pdf', { mimeType: 'application/pdf', fileSize: 2048 }), kind: 'file' }
const PHOTO: ChannelFile = { message: fileMessage('$photo', 'm.image', 'whiteboard.jpg'), kind: 'image', threadRootId: '$root' }
const FILES: Files = { files: [PHOTO, PLAN], unreadable: 0 }

async function open(overrides = {}) {
  const user = userEvent.setup()
  const rendered = renderWithMatrix(<ChannelFiles room={room} />, { listFiles: vi.fn(() => FILES), ...overrides })
  await user.click(screen.getByRole('button', { name: 'Files in this conversation' }))
  return { ...rendered, user, dialog: screen.getByRole('dialog', { name: 'Files in general' }) }
}

afterEach(async () => {
  await act(() => activateLanguage('en'))
})

describe('ChannelFiles', () => {
  it('lists every file with who shared it, when, and where', async () => {
    const { dialog } = await open()
    const items = within(dialog).getAllByRole('listitem')
    expect(items.map((item) => item.querySelector('p')?.textContent)).toEqual(['whiteboard.jpg', 'plan.pdf'])
    expect(items[0]).toHaveTextContent(/Anna, .*2026.*, in a thread/)
    expect(items[1]).toHaveTextContent('2.0 KB')
    expect(within(items[1]).getByRole('button', { name: 'Open plan.pdf' })).toBeInTheDocument()
    expect(within(items[0]).getByRole('button', { name: 'Download whiteboard.jpg' })).toBeInTheDocument()
  })

  it('shows one kind at a time, with how many there are of each', async () => {
    const { user, dialog } = await open()
    expect(within(dialog).getByRole('radio', { name: 'All (2)' })).toBeChecked()
    await user.click(within(dialog).getByRole('radio', { name: 'Pictures (1)' }))
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(1)
    expect(within(dialog).getByText('whiteboard.jpg')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('radio', { name: 'Videos (0)' }))
    expect(within(dialog).getByText('None of the files found so far are of this kind.')).toBeInTheDocument()
  })

  it('goes to the message, in its thread when it was posted in one, and closes', async () => {
    const revealMessage = vi.fn().mockResolvedValue('thread')
    const { user, dialog } = await open({ revealMessage })
    await user.click(within(dialog).getByRole('button', { name: 'Show in the thread: whiteboard.jpg' }))
    expect(revealMessage).toHaveBeenCalledWith(room.roomId, '$photo')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('stays open and says so when the message is gone', async () => {
    const { user, dialog } = await open({ revealMessage: vi.fn().mockResolvedValue('missing') })
    await user.click(within(dialog).getByRole('button', { name: 'Show in the conversation: plan.pdf' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('That message is no longer there.')
  })

  it('looks further back on request, and says what it found', async () => {
    let found = FILES
    const listFiles = vi.fn(() => found)
    const loadOlderFiles = vi.fn(async () => {
      found = { files: [...FILES.files, { ...PLAN, message: { ...PLAN.message, eventId: '$old', fileName: 'old.txt' } }], unreadable: 0 }
      return true
    })
    const { user, dialog, rerender, matrix } = await open({ listFiles, loadOlderFiles, canLoadOlder: true })
    await user.click(within(dialog).getByRole('button', { name: 'Look further back' }))
    expect(loadOlderFiles).toHaveBeenCalled()
    // The conversation's messages change when a page loads; that is what reads the list again.
    rerender(
      <Ctx.Provider value={{ ...matrix, messages: [PLAN.message] }}>
        <ChannelFiles room={room} />
      </Ctx.Provider>,
    )
    expect(within(dialog).getByRole('status')).toHaveTextContent('1 more file found.')
    expect(within(dialog).getByText('old.txt')).toBeInTheDocument()
  })

  it('says when there is nothing further back to look in', async () => {
    const { dialog } = await open({ canLoadOlder: false, listFiles: vi.fn(() => ({ files: [], unreadable: 0 })) })
    expect(within(dialog).getByText('Nobody has shared a file here.')).toBeInTheDocument()
    expect(within(dialog).getByRole('status')).toHaveTextContent('That is every file you can see here, back to the start.')
    expect(within(dialog).queryByRole('button', { name: 'Look further back' })).toBeNull()
  })

  it('says how many messages it could not decrypt rather than looking complete', async () => {
    const { dialog } = await open({ listFiles: vi.fn(() => ({ files: [PLAN], unreadable: 3 })) })
    expect(within(dialog).getByText('3 messages here could not be decrypted on this device. Files among them are not listed.')).toBeInTheDocument()
  })

  it('speaks German', async () => {
    await act(() => activateLanguage('de'))
    const user = userEvent.setup()
    renderWithMatrix(<ChannelFiles room={room} />, { listFiles: vi.fn(() => FILES) })
    await user.click(screen.getByRole('button', { name: 'Dateien in dieser Unterhaltung' }))
    const dialog = screen.getByRole('dialog', { name: 'Dateien in general' })
    expect(within(dialog).getByRole('radio', { name: 'Bilder (1)' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'plan.pdf öffnen' })).toBeInTheDocument()
  })
})
