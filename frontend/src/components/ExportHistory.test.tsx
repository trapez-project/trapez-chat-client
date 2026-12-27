// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ExportHistory from './ExportHistory'
import { renderWithMatrix } from '../test/matrix'
import type { MatrixRoom } from '../types/matrix'

vi.mock('../utils/saveFile', () => ({ saveFile: vi.fn() }))
import { saveFile } from '../utils/saveFile'

const room: MatrixRoom = { roomId: '!r:example.org', name: 'general', isSpace: false, memberCount: 3 }

async function open(overrides = {}, target: MatrixRoom = room) {
  const rendered = renderWithMatrix(<ExportHistory room={target} />, {
    currentUserId: '@peter:example.org',
    displayName: 'Peter',
    ...overrides,
  })
  await rendered.user.click(screen.getByRole('button', { name: 'Export history' }))
  return rendered
}

describe('ExportHistory', () => {
  beforeEach(() => vi.mocked(saveFile).mockClear())
  afterEach(() => vi.restoreAllMocks())

  it('says what the file will hold before anything is made', async () => {
    await open()
    expect(screen.getByRole('dialog', { name: 'Export the history of general' })).toBeVisible()
    expect(screen.getByText(/Every message you can read here, from the first one/)).toBeVisible()
    expect(screen.queryByText(/plain text/)).toBeNull()
    expect(screen.getByRole('radio', { name: /A page to read/ })).toBeChecked()
  })

  it('warns that an encrypted conversation goes into the file in plain text', async () => {
    await open({}, { ...room, encrypted: true })
    expect(screen.getByText(/The file holds it in plain text/)).toBeVisible()
  })

  it('exports in the chosen format, saves the file, and says what it saved', async () => {
    const { user, matrix } = await open()
    await user.click(screen.getByRole('radio', { name: /Data for other programs/ }))
    await user.click(screen.getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(saveFile).toHaveBeenCalledWith('trapez-general-2026-12-27.html', '<!DOCTYPE html>', 'text/html;charset=utf-8'))
    expect(matrix.exportHistory).toHaveBeenCalledWith(room, 'json', 'Peter (@peter:example.org)', expect.any(Function))
    expect(screen.getByRole('status')).toHaveTextContent('Saved 2 messages as trapez-general-2026-12-27.html.')
    expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled()
  })

  it('counts the messages while the history loads, and cannot be closed half-way', async () => {
    let finish: () => void = () => {}
    const exportHistory = vi.fn((_room, _format, _by, onProgress: (n: number) => void) => {
      onProgress(150)
      return new Promise((resolve) => {
        finish = () => resolve({ fileName: 'f.html', content: '', mimeType: 'text/html', complete: false, messages: 150 })
      })
    })
    const { user } = await open({ exportHistory })
    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(screen.getByRole('status')).toHaveTextContent('Loading the history… 150 messages so far')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeVisible()
    finish()
    // History that stopped short of the beginning is said, not left to be noticed.
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('the file starts later than the conversation'))
  })

  it('says in plain words when it fails, and saves nothing', async () => {
    const exportHistory = vi.fn().mockRejectedValue(new Error('This conversation is not loaded yet. Try again in a moment.'))
    const { user } = await open({ exportHistory })
    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This conversation is not loaded yet.')
    expect(saveFile).not.toHaveBeenCalled()
  })

  it('names the exporter by id alone when there is no display name', async () => {
    const { user, matrix } = await open({ displayName: null })
    await user.click(screen.getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(matrix.exportHistory).toHaveBeenCalledWith(room, 'html', '@peter:example.org', expect.any(Function)))
  })
})
