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

const SERVER_SIDE_WORKS = 'Search, link previews and notifications all work here.'

export function describeRoomMode(room: Pick<MatrixRoom, 'isPrivate' | 'encrypted'>): RoomModeWords {
  const mode = roomMode(room)

  if (mode === 'confidential') {
    return {
      mode,
      label: 'Encrypted',
      sentence: 'Only the people in this conversation can read it. The server holds what it cannot open.',
      consequences: [
        'Searching does not reach these messages — the server has nothing to look through. A search that skipped this conversation says so.',
        "Link previews are not fetched here unless you ask, or the domain is on your list or your administrator's: fetching one hands the link to the server.",
        'Somebody who joins later reads what was said before they arrived only if the person inviting them passes it on.',
        'Nobody can switch this off. A conversation is encrypted from the moment it is made, or never.',
      ],
    }
  }

  if (mode === 'closed') {
    return {
      mode,
      label: 'Not encrypted',
      sentence: 'Invitation only — but the server can read what is said here.',
      consequences: [
        SERVER_SIDE_WORKS,
        'Who gets in is controlled; what is said is not hidden from whoever runs the server. That is a promise about how it is run, not something the arithmetic prevents.',
      ],
    }
  }

  return {
    mode,
    label: 'Not encrypted',
    sentence: 'Anybody on this server can join this channel and read what is said here.',
    consequences: [
      SERVER_SIDE_WORKS,
      'Somebody who joins later can read what was said before they arrived.',
    ],
  }
}
