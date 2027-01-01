import { useCallback } from 'react'
import type { RefObject } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import { reminderContent, roomKnown } from '../matrix/reminders'
import type { ScheduleContent } from './useScheduledMessages'
import type { MatrixMessage } from '../types/matrix'

/**
 * Setting a reminder: the note to self is made if there is none yet, and the
 * reminder handed to the server to send there. See `matrix/reminders.ts`.
 */
export function useReminders(
  clientRef: RefObject<MatrixClient | null>,
  noteRoom: () => Promise<string | null>,
  scheduleContent: ScheduleContent,
) {
  return useCallback(
    async (message: MatrixMessage, sendAt: number) => {
      const client = clientRef.current
      const roomId = client && (await noteRoom())
      if (!client || !roomId) throw new Error('Not signed in')
      await roomKnown(client, roomId)
      await scheduleContent(roomId, reminderContent(client, message, roomId), sendAt)
    },
    [clientRef, noteRoom, scheduleContent],
  )
}
