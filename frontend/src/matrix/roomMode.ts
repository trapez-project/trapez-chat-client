import { t } from '@lingui/core/macro'
import { roomMode } from '@trapez-project/matrix-core'
import type { MatrixRoom, RoomMode } from '@trapez-project/matrix-core'

/**
 * How a room runs, in words somebody can act on.
 *
 * The library answers which mode a room is in; this says what that means for
 * the person looking at it. The two are apart because the archivar needs the
 * answer and has no interface to put it in — and because the wording is the
 * part that will be argued over, which is easier when it is in one file.
 *
 * Nothing here mentions recording. A member that joins a room to archive it
 * is in the plan and does not exist, so no room is recorded, and a badge
 * saying "not recorded" would be answering a question nobody can yet ask.
 */

export interface RoomModeWords {
  mode: RoomMode
  /** For the header: as short as it can be without being a riddle. */
  label: string
  /** What it means, in one sentence. */
  sentence: string
  /** What follows from it — the things people find out the hard way. */
  consequences: string[]
}

export function describeRoomMode(room: Pick<MatrixRoom, 'isPrivate' | 'encrypted' | 'isSelf'>): RoomModeWords {
  const mode = roomMode(room)
  // Built on every call, not once when the file loads: a sentence made at
  // load time is made before anybody has chosen a language, and stays English.
  const serverSideWorks = t`Search, link previews and notifications all work here.`

  if (room.isSelf) {
    return mode === 'confidential'
      ? {
          mode,
          label: t`Encrypted`,
          sentence: t`Only you can read this. The server holds what it cannot open.`,
          consequences: [
            t`Searching does not reach these messages — the server has nothing to look through. A search that skipped this conversation says so.`,
            t`Link previews are not fetched here unless you ask, or the domain is on your list or your administrator's: fetching one hands the link to the server.`,
            t`On a new device you need your recovery key to read what you wrote before.`,
          ],
        }
      : {
          mode,
          label: t`Not encrypted`,
          // Trapez makes this room encrypted. Another app may not have.
          sentence: t`Nobody else is in here — but the server can read what you write.`,
          consequences: [serverSideWorks],
        }
  }

  if (mode === 'confidential') {
    return {
      mode,
      label: t`Encrypted`,
      sentence: t`Only the people in this conversation can read it. The server holds what it cannot open.`,
      consequences: [
        t`Searching does not reach these messages — the server has nothing to look through. A search that skipped this conversation says so.`,
        t`Link previews are not fetched here unless you ask, or the domain is on your list or your administrator's: fetching one hands the link to the server.`,
        t`Somebody who joins later reads what was said before they arrived only if the person inviting them passes it on.`,
        t`Nobody can switch this off. A conversation is encrypted from the moment it is made, or never.`,
      ],
    }
  }

  if (mode === 'closed') {
    return {
      mode,
      label: t`Not encrypted`,
      sentence: t`Invitation only — but the server can read what is said here.`,
      consequences: [
        serverSideWorks,
        t`Who gets in is controlled; what is said is not hidden from whoever runs the server. That is a promise about how it is run, not something the arithmetic prevents.`,
      ],
    }
  }

  return {
    mode,
    label: t`Not encrypted`,
    sentence: t`Anybody on this server can join this channel and read what is said here.`,
    consequences: [
      serverSideWorks,
      t`Somebody who joins later can read what was said before they arrived.`,
    ],
  }
}
