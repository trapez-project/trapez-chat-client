/**
 * How many elements may still fail WCAG colour contrast, per screen.
 *
 * This is debt that existed before the check did, not permission to add more.
 *
 * The suite fails if a number goes **up**, and also if it goes **down**
 * without being lowered here — so a fix cannot quietly be lost again later.
 * A screen with no entry has a budget of zero, which is where a screen lands
 * once its debt is cleared: remove the line rather than writing `0`, and when
 * this object is empty, delete the file and let contrast fail like every
 * other violation.
 *
 * **State, M4 groundwork:** the five screens recorded here first — login,
 * register, a channel, and both tabs of the channel dialog — carried twenty
 * failing elements between them, almost all of them `text-gray-400` and
 * `text-gray-500` on a dark background at around 2.8:1 where 4.5:1 is
 * required. Sixteen are fixed. Login and register are clear, so their entries
 * are gone.
 *
 * **Every element still counted below is in `ChatArea.tsx` or
 * `MessageBubble.tsx`** — the date divider, the message timestamp, the
 * "Trapez" placeholder in the conversation header, and the two lines of the
 * empty state. Both files belonged to other people during the wave this was
 * written in, so the numbers are recorded rather than fixed. Each entry says
 * which element it is; fixing one means lowering the number in the same
 * change, because a drop that is not recorded fails the suite too.
 *
 * What nothing here covers, because axe does not measure it: placeholder
 * text. `placeholder-gray-500` on `bg-gray-700` is about 2.1:1, on every text
 * field in the client. See doc/accessibility.md.
 */

/** Every screen the gate scans. The names are the test's own. */
export type A11yScreen =
  | 'login'
  | 'register'
  | 'channel'
  | 'channelDialog'
  | 'channelCreate'
  | 'profile'
  | 'leaveChannel'
  | 'thread'

export const contrastBudget: Partial<Record<A11yScreen, number>> = {
  /** `ChatArea.tsx`: the date divider. `MessageBubble.tsx`: the timestamp. */
  channel: 2,
  /** `ChatArea.tsx`: the "Trapez" placeholder in the header, behind the dialog. */
  channelDialog: 1,
  /** The same placeholder. */
  channelCreate: 1,
  /** The same placeholder. */
  profile: 1,
  /** `ChatArea.tsx`: both lines of the "No messages yet" empty state. */
  leaveChannel: 2,
  /** The date divider, and the timestamp on the message in each of the two panes. */
  thread: 3,
}
