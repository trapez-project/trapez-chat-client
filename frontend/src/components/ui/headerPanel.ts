/**
 * Where a panel opened from the channel header goes, and how big it may get.
 *
 * On a wider screen it hangs below the header's group of settings, at its
 * right edge, and is never taller than the window: with large text a panel
 * can be longer than the screen, and then it scrolls inside itself instead of
 * running off the bottom of the conversation, which would cut it off.
 *
 * On a phone it is a sheet over the whole screen with a small margin. Hung
 * from the header, it started wherever the header ended — on a phone with
 * large text, half-way down — and had half a screen left to be in.
 *
 * Only placement and size: each panel keeps its own colours and padding.
 */
export const HEADER_PANEL =
  'absolute right-0 top-full mt-1 w-80 max-h-[calc(100dvh-8rem)] overflow-y-auto ' +
  'max-sm:fixed max-sm:inset-x-3 max-sm:top-3 max-sm:mt-0 max-sm:w-auto max-sm:max-h-[calc(100dvh-1.5rem)]'
