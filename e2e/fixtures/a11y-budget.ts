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
 * `text-gray-500` on a dark background, at around 2.8:1 where 4.5:1 is
 * required. The accessibility pass went through the components it owns and
 * took those to zero, so the entries are gone.
 *
 * What it did **not** fix, and what will reappear here the moment anyone adds
 * it back: placeholder text (`placeholder-gray-500` on `bg-gray-700` is about
 * 2.1:1). axe does not measure placeholder contrast, so the figure never
 * reached this file in the first place — see doc/accessibility.md.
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

export const contrastBudget: Partial<Record<A11yScreen, number>> = {}
