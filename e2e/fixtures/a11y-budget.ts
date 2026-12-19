/**
 * How many elements may still fail WCAG colour contrast, per screen.
 *
 * This is debt that existed before the check did, not permission to add more.
 * The palette uses `text-gray-400` and `text-gray-500` for secondary text,
 * which lands near 2.8:1 where 4.5:1 is required; putting that right is a
 * design pass and belongs to M4.
 *
 * The suite fails if a number goes **up**, and also if it goes **down**
 * without being lowered here — so a fix cannot quietly be lost again later.
 * When a number reaches zero, remove the entry; when they all do, delete this
 * file and let contrast fail like every other violation.
 */
export const contrastBudget = {
  login: 2,
  register: 2,
  channel: 4,
  channelDialog: 5,
  channelCreate: 7,
} as const
