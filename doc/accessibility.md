# Accessibility

Trapez is built to **WCAG 2.2 level AA**, the benchmark [EN 301 549][en] uses and the
one German public buyers apply through [BITV 2.0][bitv]. It is not there yet. This page
says what has been done, how it is checked, what the checks cannot see, and what is
still missing — in that order, because the last section is the one that matters when
somebody asks.

**Trapez is not conformant to WCAG 2.2 AA today, and nothing here should be read as a
conformance claim.** A conformance report — criterion by criterion — is an
[M4](../ROADMAP.md#m4--usability-and-accessibility) deliverable and will be written when
there is something to report.

An *accessibility statement* in the sense of BITV 2.0 or the BFSG is something else: it
is published by whoever offers the service, for their own installation, with their own
contact for complaints. A public body running Trapez writes one for its installation and
can build it on the conformance report. The project itself does not publish one.

[en]: https://www.etsi.org/deliver/etsi_en/301500_301599/301549/
[bitv]: https://www.gesetze-im-internet.de/bitv_2_0/

---

## What works today

| | |
|---|---|
| **Accessible names** | Every control in the sidebars, the dialogs and the sign-in form carries one. Icon buttons that used to be announced as "plus button", "right arrow" or a single letter now say what they do, and controls that repeat down a list — *Join*, *Leave channel* — name the channel they belong to |
| **Dialogs** | `role="dialog"`, `aria-modal="true"`, a name from their own heading, Escape to close, the focus trapped while open and handed back to whatever opened it — all of it from one shell, `src/a11y/Dialog.tsx`, including the list of a channel's pinned messages and a channel's long member list. The emoji picker is the exception on purpose: it is a popup beside the button that opens it rather than a modal, so Escape closes it and the page behind it stays reachable |
| **Landmarks** | `main` around the conversation, named `nav` regions for the workspace rail and the channel list, a named `aside` for the thread panel |
| **Headings** | The workspace name is the `h1`; the sidebar sections, the thread panel and the channel on screen are `h2` |
| **Skip link** | The first tab stop on the main screen jumps past both sidebars into the conversation |
| **Live regions** | The channel timeline and the thread replies are `role="log"`, but silent (`aria-live="off"`): a log reads out everything added to it, and twenty messages arriving at once were read out twenty times. Each has a polite status line of its own instead, which says one message as *"Bob: lunch at noon?"* and a burst as one sentence: *"3 new messages from Bob and Carol"*, or *"from 4 people"*. Messages arriving within a second of each other count as one burst. Not announced: the history a room opens with, older messages loaded by scrolling up, and your own. A long message is cut at 140 characters, a file is announced by its kind and name, and a message the device cannot decrypt is announced as exactly that. `src/a11y/arrivals.ts` decides what is said. The summary says that messages came, not where they start, so the latest one is also the first entry in [quick access](keyboard.md#quick-access): **Ctrl+K**, **Enter** puts the focus on the first message it counted, and reading on from there reads them in order. In a thread, the same goes for the replies |
| **Keyboard** | The sign-in form, the sidebars, the dialogs, the settings panels, the call controls, the account menu and the message box's formatting row are fully operable. The account menu is an ARIA menu and the formatting row an ARIA toolbar, both on `src/a11y/useRovingFocus.ts`: one tab stop, arrow keys between the items, Escape to leave the menu. The formatting buttons used to carry `tabIndex={-1}` and could not be reached from a keyboard at all. Every key that does something beyond Tab and Enter is listed in [keyboard.md](keyboard.md), quick access on Ctrl+K included |
| **The controls on a message** | Reacting, replying, opening a thread, editing, pinning and deleting are buttons in a row on the message itself, each named for what it does rather than for the icon on it. The row is in the document at all times and appears as soon as anything in it takes the focus, so Tab reaches every one of them. It used to be `hidden group-hover:flex` — absent from the page until a pointer arrived — and a thread could not be opened without a mouse |
| **Focus indicator** | A violet 2px `:focus-visible` outline in the base stylesheet, so it holds on the dark sidebars and the white conversation alike |
| **Target size** | The controls in the sidebars and dialogs are at least 24×24 px (WCAG 2.5.8) |
| **Reduced motion** | `prefers-reduced-motion: reduce` turns off transitions, animations and smooth scrolling |
| **Errors in plain words** | No error reaches the screen as the SDK builds it, which was `MatrixError: [403] Invalid username or password. (https://…/_matrix/client/v3/login)`. `src/utils/plainError.ts` turns it into one sentence for what the person was doing (*"The username or password is wrong."*, *"You are not allowed to invite people to this channel."*), names a server that could not be reached, says when the server itself failed, and how long to wait when it limits attempts. A bare Matrix code is never shown. A failed join used to say nothing at all; it now says why on the channel's row, as an alert |
| **Read-aloud** | Any message can be read out from its own row of controls (*Read this message aloud*, which becomes *Stop reading aloud* while it speaks). A switch in the channel header's *Read aloud* panel reads new messages in the open channel as they arrive, one after the other, and not your own; while it is on, the screen-reader status line stays quiet so the two are never heard together. The panel also sets the voice, speed and pitch, has a *Try it* button, and a *Stop reading* button stands beside it whenever anything is being read. What is said is the sender, then the message made fit to hear: markdown markers dropped, a link named by its site (*"a link to github.com"*), a code block announced with its length instead of being read out, a file by its kind and name. Those words are in the page's language (*"Anna hat ein Bild gesendet"*), and so is the voice: without a voice chosen in the panel, one that speaks the page's language comes before the device's default, because an English voice reading German is not understood. The words of the message itself are read as they were written. The screen reader's line about new messages is in the page's language too (*"3 neue Nachrichten von Anna und Bo"*), and a ring left in the channel is not part of it: the ringing panel says who is calling. The speaking is done by the browser, and **only with a voice installed on the device**: Chrome's *Google* and Edge's *Online* voices send the text to their maker to be spoken, so Trapez never offers or uses them, and a device with no local voice does not get the function at all. The settings stay in this browser, because voices are per device. `src/a11y/speech.ts` decides what is said, `src/a11y/ReadAloudProvider.tsx` says it |
| **Display settings** | The channel header's *Display* panel sets three things: **contrast** — *Same as this device*, *Standard* or *High* — where high contrast is near-black on white and near-white on black, firm lines instead of faint grey ones, no shadows, a wider focus outline. Out of the box it is *Same as this device*: a phone or computer with *Increase contrast* switched on asks every page for more contrast (`prefers-contrast: more`), and Trapez draws high contrast for as long as it asks, from the sign-in screen on and without a reload when the switch changes; choosing Standard or High overrides the device on every device of the account. Then, off until somebody chooses them, **large controls** (a quarter more room in and around every button, field and row) and **text size** from 100 to 200%. Three presets set them together: *Standard*, *Large text*, *High contrast, large text*. The text size multiplies the size set in the browser rather than replacing it; padding grows at half the rate of the text, so that 200% text is not 200% zoom and the message box keeps its width on a phone. At the largest settings a browser test checks, on a phone and on a laptop, that nothing scrolls sideways, every button in the channel header and the panel itself can be reached, and the newest message is on screen; axe scans a channel in high contrast. The settings are kept in the account, so every device follows, and in the browser, so the page is drawn right from its first frame. What the account holds is the three values — `contrast`, `controls`, `text_scale` — and never the preset, nor what a device said about contrast: account data is readable by whoever runs the server, and *"high contrast, 150%"* says nothing about why somebody chose it. See [doc/security.md](security.md#the-display-settings-are-plain-values). `src/a11y/display.ts` and the high-contrast block in `src/index.css` |
| **Colour contrast** | Every screen the gate scans passes, and a contrast failure fails the build like any other violation. Placeholder text, which axe does not measure, is held to 4.5:1 by hand: `placeholder-gray-300` on the dark fields (about 7:1 on `bg-gray-700`), `placeholder-gray-500` on the white message box (about 4.8:1) |

---

## How it is tested

Three layers, described in full in [testing.md](testing.md). Accessibility uses all
three, because each catches what the others cannot.

### 1. The axe gate — `e2e/specs/a11y.spec.ts`

[axe-core][axe] runs over eight screens against the WCAG 2.0 A/AA, 2.1 AA and 2.2 AA
rule sets: the sign-in form, the registration form, a channel with a conversation in it,
both tabs of the channel dialog, the profile dialog, the leave-channel dialog, and an
open thread. **Every violation fails the build**, with colour contrast on the ratchet
described below.

[axe]: https://github.com/dequelabs/axe-core

### 2. The keyboard suite — `e2e/specs/keyboard.spec.ts`

Real presses in a real browser: signing in without touching the mouse, the skip link
moving the focus rather than only the scroll position, Tab failing to escape an open
dialog ten times running, Escape returning the focus to the control that opened it, a
control that only appears on hover being reachable and *visible* from the keyboard, and
the message box's formatting row being reachable at all and costing one tab stop rather
than eight, and a thread opened from the controls on a message, answered and closed
again, with Tab arriving at *Reply in thread* and the control visible once it does.
The settings panels are opened, a switch in each turned over with Space, and Tab
followed past the last control to make sure it lands on something the panel does not
cover. A call is started, muted and left, and a ringing one answered, all with the keys,
checking after each step that the focus is somewhere rather than dropped on the page:
a control that removes itself (*Answer*, *Leave*) and a button disabled while it works
(*Joining…*) each sent the next Tab back to the top of the page until this suite found
them.

### 3. Component tests — `src/a11y/Dialog.test.tsx`, `src/components/ProfileModal.test.tsx`, `src/components/MessageInput.test.tsx`

Focus behaviour is a sequence, not a state, and a scanner only ever sees a state. These
assert that the focus moves into a dialog when it opens, wraps at both ends, and comes
back afterwards — and, for the formatting toolbar, that the row has exactly one tab stop
and that the arrow keys wrap around both ends of it.

The last of those is the subtle one. React applies `autoFocus` while it commits the DOM,
which is **before any effect runs** — so a focus trap that asks "who was focused?" in an
effect finds the dialog's own first field, not the button that opened the dialog, and
"restores" the focus to an element that is about to be removed. The focus lands on
`<body>` and the next Tab starts again from the top of the page. `useFocusTrap` captures
the opener during the first render instead.

That was proved rather than assumed: moving the capture into the effect made exactly one
test fail — *ProfileModal › gives the focus back to the button that opened it* — while
the shell's own tests stayed green, because the shell's test harness has no `autoFocus`
field in it. That is why both tests exist.

---

## What the automated gate cannot catch

This section is the point of the page. axe finds roughly a third of WCAG problems — the
mechanical ones. **A green run is a floor, not a pass**, and the project has two
first-hand examples of why.

- **A `placeholder` hides a missing label.** Unlinking a `<label>` from its input did
  not fail the gate, because the placeholder supplies a fallback accessible name. The
  *functional* tests caught it, because they address controls the way a screen reader
  does. A placeholder is not a label: it disappears as soon as anything is typed, it is
  invisible to a voice-control user looking for a field to name, and it is usually below
  AA contrast.
- **A screen that is never visited is never checked.** The first version of the gate
  scanned only the browse tab of the channel dialog, so the two switches on the create
  tab — at that point unnamed buttons — were never looked at, and removing their labels
  changed nothing at all. Every new screen or tab needs its own scan; nothing will tell
  you otherwise.

Three more limits, specific to what is written above:

- **axe does not measure placeholder contrast.** It was `placeholder-gray-500` on
  `bg-gray-700`, about 2.1:1 against a required 4.5:1, on every dark text field, and no
  scan ever said so. It is now `placeholder-gray-300`, the lightest grey that still
  reads as a placeholder beside white typed text, and the one the search field already
  used. Nothing checks that it stays that way except reading the class.
- **axe cannot tell whether a name is a good name.** `aria-label="Button"` passes. So
  does a label that describes the icon instead of the action.
- **No automated check has an opinion on reading order, or on whether a live region
  announces something a person can follow.** Both need a human with a screen reader.

---

## What is still missing

Nothing below is implemented. All of it belongs to
[M4](../ROADMAP.md#m4--usability-and-accessibility).

| | |
|---|---|
| **A screen-reader session** | NVDA and VoiceOver, by a person, on the real client. Nothing here substitutes for it, and until it has happened the client should not be described as usable with a screen reader |
| **The conformance report** | Every WCAG 2.2 A and AA criterion: supported, partly supported, not supported, or not yet checked by a person, each with a reason. Written against what the screen-reader session finds, not against this page |

---

## Working on this

- **Address controls by their accessible name in tests.** `getByRole('button', { name:
  'Send invite' })`, never a CSS class. A control with no accessible name cannot be
  driven that way, so writing the test finds the bug. The first six browser tests found
  three.
- **A new screen needs an entry in the axe gate.** It will not be scanned otherwise.
- **Icon-only buttons need `aria-label`, and the icon needs `aria-hidden="true"`.** Text
  content beats `title` when a browser works out an accessible name, so a button
  containing a glyph is announced as that glyph however good the tooltip is.
- **Where a control has visible text, the accessible name has to start with it**
  (WCAG 2.5.3). `aria-label="Inline code"` on a button showing `</>` is a mismatch, and
  speech control cannot drive it. Marking the visible text `aria-hidden` does not settle
  it — the avatar control in the profile dialog was flagged again after exactly that
  attempt. Give the button the words instead: the circle of initials is decoration, and
  "Change picture" underneath is both what is read and what is seen.
- **Shared helpers live in `src/a11y/`:** `Dialog` (the modal shell), `useFocusTrap`,
  `useRovingFocus` and `tabbableWithin`. Use them rather than writing a fifth variant.

See [ROADMAP.md](../ROADMAP.md) for where this sits, and [testing.md](testing.md) for
the test suite as a whole.
