import type { MatrixRoom } from '../types/matrix'

/**
 * The conversations as the sidebar lists them: the note to oneself first,
 * under the name Trapez gives it.
 *
 * It is named here rather than on the server, where a name would be in one
 * language for ever and readable by whoever runs it. Left alone, the SDK
 * calls a room with nobody else in it "Empty room".
 */
export function withSelfFirst(conversations: MatrixRoom[], name: string): MatrixRoom[] {
  if (!conversations.some((room) => room.isSelf)) return conversations
  return [
    ...conversations.filter((room) => room.isSelf).map((room) => ({ ...room, name })),
    ...conversations.filter((room) => !room.isSelf),
  ]
}
