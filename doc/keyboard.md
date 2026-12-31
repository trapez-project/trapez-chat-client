# Keyboard

Everything in Trapez can be reached with the keyboard. Tab and Shift+Tab move between
controls, and Enter or Space presses one, as on any web page. This page lists the keys
that do something beyond that.

**Cmd** replaces **Ctrl** on a Mac in every shortcut below.

---

## Quick access

**Ctrl+K** opens quick access, from anywhere. Type a few letters and choose with the
arrow keys and Enter:

- **What has just arrived:** after new messages were announced (*"3 new messages from
  Bob"*), the first entry is *Go to the first of the 3 new messages*, so **Ctrl+K** and
  **Enter** put the focus on the first of them. From there, reading on reads them in
  order. In an open thread, the same goes for its new replies. The entry stays until the
  next messages arrive or another conversation is opened.
- **A conversation:** a channel, a direct message or a group conversation. With
  nothing typed, the ones with new messages come first. `#` in front of a channel's
  name is optional, and accents don't matter, so `mul` finds *Müller*.
- **An action in the open conversation:** inviting someone, the members, the pinned
  messages, the files, starting a poll, starting or joining the call, exporting the
  history, muting or unmuting it.
- **An action anywhere:** creating or finding a channel, a new direct message, the
  profile, notifications (which opens the profile dialog at them), and the Display,
  Read aloud, Privacy and Recovery panels.
  Some are found by other words too: *contrast* finds the Display settings.
- **A search:** whatever was typed is always offered as *Search messages for "…"*. When
  nothing else fits, it is the only entry, so **Ctrl+K**, a word and **Enter** searches
  for the word. That is what Ctrl+K did before quick access existed.

A panel opened from quick access gets the focus, as it would after a click. **Escape**
closes quick access and puts the focus back where it was. **Ctrl+K** closes it too.

Quick access only offers what is on the screen right now. For example, *Pinned messages*
only appears in a conversation that has some.

---

## Key map

### Anywhere

| Keys | What they do |
|---|---|
| **Ctrl+K** | Quick access, above |
| **Tab**, first press on a page | *Skip to the conversation*, past the sidebars |
| **Escape** | Closes the dialog, panel or menu that is open, and puts the focus back on the control that opened it |

Inside a dialog, Tab and Shift+Tab stay inside it until it is closed.

### The message box

| Keys | What they do |
|---|---|
| **Enter** | Sends the message |
| **Shift+Enter** | A new line in the same message |
| **Ctrl+B** / **Ctrl+I** | Bold / italic, around the selection or as a placeholder to type over |
| **@** | Offers the people in the room ([mentions](search-and-notifications.md#mentions)) |
| **/** at the start | Offers the commands ([commands](formatting-messages.md#commands)) |

While one of those two lists is open, it owns these keys:

| Keys | What they do |
|---|---|
| **↑** / **↓** | Move through the list |
| **Enter** or **Tab** | Take the highlighted entry. For a command already typed out in full, Enter sends it |
| **Escape** | Closes the list and leaves the text as it is |

### Editing a message

| Keys | What they do |
|---|---|
| **Enter** | Saves the edit |
| **Shift+Enter** | A new line |
| **Escape** | Cancels, and the message stays as it was |

### Rows of buttons

The formatting buttons above the message box and the account menu are one Tab stop each.
Inside them:

| Keys | What they do |
|---|---|
| **←** / **→** (formatting) or **↑** / **↓** (account menu) | Move to the next or previous button |
| **Home** / **End** | Move to the first or last button |
| **Escape** | Closes the account menu |

### Calls

The call bar and the panel for a ringing call come straight after *Skip to the
conversation*, so they are a few presses of Tab from the top of the page. A ringing
call does not take the focus from whatever you are typing.

| What you press | Where the focus goes |
|---|---|
| **Start call** | Stays on the button, which now says *Leave call* |
| **Answer**, on a ringing call | To *Mute* in the call bar |
| **Decline**, on a ringing call | To the conversation |
| **Leave**, in the call bar | To the conversation, not back to *Start call*, where a second Enter would join again |

*Mute*, *Turn camera on* and *Share screen* say what they will do and change their
words with the state: *Unmute*, *Turn camera off*, *Stop sharing*.

### A picture opened larger

A picture in a message is a button: **Enter** or **Space** opens it larger, in a dialog
with the focus in it.

| Key | What it does |
|---|---|
| **+** | Zoom in by a quarter |
| **−** | Zoom out by a quarter |
| **0** | Fit the picture to the window again |
| **1** | Show it pixel for pixel |
| **Escape** | Close it; the focus goes back to the picture |

Ctrl with the mouse wheel zooms too, around the pointer. See
[Pictures](message-actions.md#pictures).

### Settings panels

*Display*, *Read aloud* and *Privacy* open a small panel with the focus in it. Tab moves
through it and then on into the conversation, and **Escape** closes it and puts the
focus back on its button. *Recovery* opens below its button and leaves the focus there,
and the next Tab goes into it.

Every panel opened from the bars at the top — search, *Display*, *Read
aloud*, *Privacy*, *Recovery* and *Device verification* — has its title on the left and
a cross on the right that closes it, as a mouse's way to do what **Escape** does. Device
verification is the exception to Escape: it opens by itself when another device asks,
and an Escape meant for a panel beside it would turn that request down, so only its
cross closes it.

---

## How this is tested

`e2e/specs/keyboard.spec.ts` covers signing in, the skip link, dialog focus, controls
that only appear on hover, the formatting row, a thread opened, answered and closed
from the keyboard, each settings panel opened, changed and closed, and a call started,
muted and left, and a ringing one answered, with the focus checked after each step. `e2e/specs/quick-access.spec.ts` covers going to a conversation and
opening a panel with the focus in it. The component tests cover each list's keys one by
one. The method behind it all is described in [accessibility.md](accessibility.md).
