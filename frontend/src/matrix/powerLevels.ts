/**
 * What a room allows, as numbers.
 *
 * `m.room.power_levels` decides who may do what, and three different parts of
 * this client have to ask: deleting a message, pinning one, and joining a
 * call. The reading of it lives here rather than beside any one of them,
 * because it belongs to none of them — and because this module needs no DOM,
 * which the one it came out of does.
 */

/** `m.room.power_levels`, as much of it as this client reads. */
export interface PowerLevels {
  users?: Record<string, number>
  users_default?: number
  events?: Record<string, number>
  events_default?: number
  state_default?: number
  redact?: number
}

/**
 * Who made this room — and in a room of version 12 or later, who else counts
 * as having made it.
 *
 * Version 11 removed the `creator` field from the create event's content:
 * whoever **sent** `m.room.create` is the creator. Version 12 went further and
 * gave creators their power implicitly, so a brand-new room's power levels
 * event reads `"users": {}` and names nobody at all. Both are read here; the
 * old content field is kept for rooms made before version 11.
 */
export function roomCreators(
  createSender: string | null | undefined,
  createContent: Record<string, unknown> | undefined,
): string[] {
  const creators: string[] = []
  const first = createSender ?? (createContent?.creator as string | undefined)
  if (first) creators.push(first)

  // From a server nobody here controls, and used to decide who may delete
  // other people's messages. Anything that is not a user id is not one.
  const extra = createContent?.additional_creators
  if (Array.isArray(extra)) {
    for (const id of extra) {
      if (typeof id === 'string' && !creators.includes(id)) creators.push(id)
    }
  }

  return creators
}

/**
 * What this person is allowed to do here, as a number.
 *
 * A creator outranks every level the room sets. That is not a nicety: Synapse
 * makes version 12 rooms, where the creator is not in `users` — the power
 * levels of a freshly created channel really do read `"users": {}` — and
 * reading only that list makes the person who created the channel look like a
 * visitor in it. It cost a browser test to find, because every unit test in
 * this file had been written against a power levels event that named people.
 */
export function powerLevelOf(
  levels: PowerLevels | undefined,
  userId: string | null | undefined,
  creators: string[] = [],
): number {
  if (!userId) return 0
  if (creators.includes(userId)) return Number.POSITIVE_INFINITY
  return levels?.users?.[userId] ?? levels?.users_default ?? 0
}
