import { useCallback } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import type { MatrixRoom } from '../types/matrix'
import {
  buildExport,
  collectMessages,
  exportFileName,
  exportToHtml,
  exportToJson,
  loadWholeHistory,
  type ExportFormat,
} from '../matrix/exportHistory'

export interface ExportedFile {
  fileName: string
  content: string
  mimeType: string
  /** Whether the history reaches back to the first message. */
  complete: boolean
  messages: number
}

export type ExportHistory = (
  room: MatrixRoom,
  format: ExportFormat,
  exportedBy: string,
  onProgress: (messages: number) => void,
) => Promise<ExportedFile>

/**
 * Exports a conversation: loads its history back to the start, then writes
 * it out. See `matrix/exportHistory.ts` for what goes into the file.
 */
export function useHistoryExport(clientRef: RefObject<MatrixClient | null>): ExportHistory {
  return useCallback<ExportHistory>(
    async (room, format, exportedBy, onProgress) => {
      const client = clientRef.current
      const live = client?.getRoom(room.roomId)
      if (!client || !live) throw new Error('This conversation is not loaded yet. Try again in a moment.')

      const complete = await loadWholeHistory(client, live, onProgress)
      const { messages, threads } = collectMessages(live)
      const now = new Date()
      const data = buildExport(
        { id: room.roomId, name: room.name, topic: room.topic, encrypted: Boolean(room.encrypted) },
        messages,
        threads,
        { exportedBy, now, complete },
      )
      return {
        fileName: exportFileName(room.name, now, format),
        content: format === 'html' ? exportToHtml(data) : exportToJson(data),
        mimeType: format === 'html' ? 'text/html;charset=utf-8' : 'application/json',
        complete,
        messages: messages.length,
      }
    },
    [clientRef],
  )
}
