# What you can do to a message

Reacting, replying, editing, deleting, pinning and polls, and the list of the files
in a conversation. This page says what each one does on the wire, what it does **not** do, and the one place where the honest
answer is uncomfortable — deleting a file.

See [ROADMAP.md](../ROADMAP.md) for everything that is still missing.

---

## Reactions

Pressing the smiley on a message opens an emoji picker; choosing one sends an
`m.reaction` event annotating that message. Everyone in the room sees the emoji
with the number of people behind it, and hovering it names them.

- **The count is of people, not events.** Somebody who reacts twice — two
  devices, or a double click — counts once.
- **Your own reaction is drawn as pressed.** Pressing it again takes it back,
  which is a redaction of the reaction event you sent. There is no "unreact" in
  Matrix; removing a reaction is deleting it.

### The picker fetches nothing

[doc/admin-configuration.md](admin-configuration.md) promises that Trapez makes
no request to any outside service: no content delivery network, no font service,
no telemetry. An emoji picker is the usual place that promise quietly breaks,
because most of them load a sprite sheet or a catalogue from somewhere.

This one cannot. An emoji is a Unicode code point drawn by the operating
system's own font, and the names behind the search box come from `node-emoji`,
which is bundled with the application. Nothing is fetched at runtime, so nothing
*can* be fetched from a third party. An image URL in `EmojiPicker.tsx` would
make that page untrue, which is why there is none.

A consequence worth knowing: an emoji is drawn by the reader's operating system,
so the same reaction looks different on Windows, macOS and Linux, and a very old
system may draw a recent emoji as an empty box. That is a font question, not a
Trapez one.

---

## Replies and threads are different things

Both answer a message. They are not the same, and the interface keeps them apart
on purpose — Slack and Mattermost blur the two, and that is the confusion the
thread sidebar exists to avoid.

| | Reply | Thread |
|---|---|---|
| Control | **Reply to this message** | **Reply in thread** |
| On the wire | `m.in_reply_to`, with no `rel_type` | `m.relates_to` with `rel_type: m.thread` |
| Where it appears | Inline in the channel, quoting what it answers | In the thread pane, and in the channel only if the sender asked for that |
| Good for | A short answer everyone should see in passing | A conversation that would otherwise take the channel over |

A reply shows the message it answers above it; pressing that quote scrolls to
the original and marks it for a moment. If the quoted message is no longer in
the part of the conversation the client has loaded, the quote says so instead of
rendering an empty line — only the most recent events of a room are reachable
today, which is the first row of [M1](../ROADMAP.md#m1--core-chat).

Inside the thread pane there is no inline reply, because a reply sent from there
would land in the channel rather than the thread.

**No reply fallback is sent.** Matrix v1.13 deprecated the quoted `> <@user>`
prefix and the `<mx-reply>` block, and asks clients to stop sending and
rendering them. A client that still relies on the fallback will show a Trapez
reply as an ordinary message rather than a quoted one.

---

## Editing

The pencil on your own message opens it for editing. Enter saves, Escape gives
up. Saving sends an `m.replace` event carrying the new text twice: once in
`m.new_content` for clients that understand edits, and once in the plain body
prefixed with `*` for those that do not.

- Only **your own** messages, because the server refuses anyone else's.
- Only **text**, because a file message's body is the file's name.
- Every edit is a new event. The original stays in the room's history, as Matrix
  requires — editing hides a mistake from the reader, it does not erase it from
  the record.

Ticking a task-list checkbox has always used this machinery; until now it was
the only thing that did.

---

## Deleting

The bin asks before it does anything. Confirming sends a **redaction**: the
server strips the message's content, tells everyone in the room, and every
client that renders the room afterwards sees an event with nothing in it.

Trapez draws that as *"message deleted"* rather than hiding the row. In a room
that has to stand up to an audit, "something was here and was removed" is
information; a message that silently disappears looks like a delivery failure.

The control appears only where the room would accept it. Matrix decides that
from the room's power levels: deleting **your own** message needs only that the
room accepts events from you at all — an announcement room may not — and
deleting **somebody else's** needs the room's `redact` level, which is 50 by
default. Where the answer is no, there is no button. A control that is offered
and then refused by the server is worse than no control.

### A room's creator is not in its power levels

Worth knowing before writing any other permission check in this client.
Synapse creates **version 12** rooms, and in those the creator's power is
implicit: it comes from having sent `m.room.create`, and the power levels event
of a brand-new channel really does read `"users": {}`. A check that reads only
that list concludes that the person who made the channel is an ordinary visitor
in it.

That is not theory. It is how the pin control came to be missing for the one
person certain to have it, and no unit test here could have caught it, because
every one of them had been written against a power levels event that named
people. The browser suite found it. `roomCreators` in
`src/matrix/messages.ts` now reads the create event — its sender, the
`additional_creators` a version 12 room may add, and the `creator` field rooms
made before version 11 used.

### Deleting a file does not delete the file

This is the uncomfortable part, and it is written down rather than glossed over.

[agents.md](../agents.md) says that deleting a file attachment must also remove
the file itself from the homeserver's media repository. That is a **Synapse
Admin API** call, and the Admin API needs server-administrator rights. An
ordinary user of a chat client does not have them and should not be given them:
an account that can delete any media on the server is an account that can do a
great deal else besides.

So what the client does is exactly this much:

- The message is redacted. Nobody in the room can see it or reach the file
  through it any more, on any client.
- The **stored file is not removed.** It stays in the homeserver's media store
  until an administrator removes it or a retention rule does.
- The confirmation box says so, in the moment it matters, when the message
  carries a file.

For the administrator's side of this — `DELETE /_synapse/admin/v1/media/...`,
and Synapse's own media retention settings — see Synapse's administration
documentation. Automating it from Trapez would need a privileged component with
its own threat model, and nothing of the sort exists yet; it is **planned**, with
the rest of the compliance work, after
[M6](../ROADMAP.md#after-m6).

Until then: **a redaction is not an erasure of the bytes.** Anyone promising a
customer otherwise is promising something this client does not do.

---

## Pinned messages

A channel can pin messages — the door code, the release checklist, whatever a
newcomer needs first. When a channel has any, the channel header says how many,
beside the member count; pressing it lists them, with a way to jump to each one.

- Pinning is **room state** (`m.room.pinned_events`), so the list belongs to the
  channel, not to you. Everybody sees the same pins.
- Changing it needs the power level the room asks for state events — 50 by
  default, so whoever created the channel can pin and an ordinary member usually
  cannot. Where the answer is no, no pin control appears. (The creator's power
  does not appear in the power levels event at all; see
  [above](#a-rooms-creator-is-not-in-its-power-levels).)
- The whole list lives in one state event, so pinning one message rewrites all
  of them.
- A pinned message that is no longer in the loaded part of the conversation is
  listed with a line saying so, rather than being dropped — a pin that silently
  vanished would look as though somebody had unpinned it.

**Channel bookmarks** — a personal list, as opposed to the channel's — are a
separate thing and are **planned**, not built. See
[M1](../ROADMAP.md#m1--core-chat).

---

## Pictures

A picture in a message is shown whole, in its own shape, at its own size or
smaller: at most 384 pixels wide and 320 high. Its frame is as wide as the
picture, so a small one does not sit in an empty grey box, and it is drawn at
its final size before the picture has arrived when the message says how large
the picture is (`info.w` and `info.h`). Trapez sends both with every picture it
uploads, and so do most other Matrix apps. So the conversation does not jump
when a picture arrives.

Where the picture comes from:

- **Up to 1 MB, in any room**: the file itself, as it was sent. An animated GIF
  moves. A smaller copy from the server would save little or nothing here, and
  for a screenshot it is often larger than the file. The size in the message is
  the sender's word, and any app can write any number there. So when the
  server's answer says the file is larger, the body is left unread and the
  scaled copy is fetched instead.
- **Larger, in a room that is not encrypted**: the homeserver's scaled copy,
  fitted into 768×768 pixels (twice the frame, for sharp screens). Synapse makes
  these copies when the picture is uploaded; Trapez never asks for a cropped
  one. It once did, and Synapse's largest crop is 96 pixels square, so a
  picture was shown as a small piece of its middle.
- **In an encrypted room**: always the file itself. The server holds
  ciphertext and cannot make a smaller copy ([Files](encryption.md#files)).

Pressing the picture opens it larger, over everything else, fitted to the
window. *Zoom in*, *Zoom out*, *Fit* and *Actual size* do what they say. So do
**+**, **−**, **0** and **1** on the keyboard, Ctrl with the mouse wheel, a
touchpad's pinch and two fingers on a touch screen. A picture larger than the
window is moved by dragging it. *Save* keeps it under its own name, and
**Escape** closes it and puts the focus back on the picture. If the message
showed a smaller copy, the file itself is fetched when the picture is opened,
and the copy is shown until it has arrived. Nothing is fetched twice: a picture
that was shown whole, any picture from an encrypted room among them, is opened
from what the page already has.

## Recordings and videos

A recording or a video is shown as a button that says how large the file is:
*Play recording* or *Play video*, with its name underneath. The file is fetched
when the button is pressed, and plays when it has arrived. Before, every one was
fetched as soon as its message was on screen — on a phone, over mobile data, for
every video scrolled past, watched or not.

The whole file is fetched either way. Synapse sends no part of a file on request
(it answers no range requests), and an encrypted file can only be checked, and
opened, once all of it is there. So a long video starts once it has arrived,
not while it is arriving. Whether a video in a room that is not encrypted can
start sooner, played straight from the server's address, is still to be tried
on the phones it matters for.

## The files of a conversation

The folder button in the channel header (or *Files in this conversation* in
[quick access](keyboard.md#quick-access)) lists every file shared in the
conversation, in the channel and in its threads, newest first. Each one says who
shared it, when, how large it is, and whether it was in a thread. You can show
pictures, videos, audio or other files on their own, open or save a file from the
list, or go to the message it came with. A file from a thread opens that thread.

- **It lists what is loaded.** A fresh sign-in loads the last thirty or so events of
  a conversation, so an older file is not on the list until the history that holds
  it is. *Look further back* fetches older history until it finds another file, the
  start of the conversation, or ten pages of a hundred events without one. Asking
  again goes on from there. It uses the same loading as scrolling up, so the
  conversation on screen then holds the same history. When there is nothing older
  to fetch, the list says that it is complete.
- **Nothing new is sent or stored.** The list is the room's own messages, read again
  by this device. Nobody in the room can tell that you looked.
- **In an encrypted room** the list holds what this device can decrypt. A message it
  cannot decrypt may be a file, so the list says how many such messages there are
  rather than looking complete.
- **A deleted file is not listed.** Deleting a message removes what it pointed to
  from the message, so there is nothing left to list. See
  [deleting a file](#deleting-a-file-does-not-delete-the-file) for what a deletion does not remove.
- **Open or save.** A PDF or a text file opens in a new tab, as plain text in the
  case of a text file, and anything else is saved. The button says which it will be.
  This is the same rule as the file in the message itself.

---

## Polls

A poll is a question with two answers or more. Start one with the poll button beside
the message box, with *Start a poll* in [quick access](keyboard.md#quick-access), or
by typing `/poll` with the question after it if you like. The question comes first,
then one field per answer, up to twenty. A box decides whether the results show while
the poll is open, or only once you end it.

Everyone in the conversation votes by pressing an answer. Pressing it again takes the
vote back, and pressing another answer moves the vote there. Whoever started the poll
ends it with *End poll*, after a second question, because an ended poll cannot be
reopened. So can anybody the channel allows to delete other people's messages. After
the end, the poll shows its result, with the answer that got the most votes marked
and your own vote beside your answer, and votes sent later do not count.

- **A vote is not anonymous.** It is an event signed by the person who cast it, like
  a message. Everybody in the conversation can see who chose what by looking at the
  events, whatever the poll shows on screen. The dialog says so before a poll is
  started, and every poll says it again underneath. A poll that keeps its results
  back until the end hides the counts, not the voters.
- **Works with Element.** Polls are [MSC3381](https://github.com/matrix-org/matrix-spec-proposals/pull/3381),
  sent under the names Element uses (`org.matrix.msc3381.poll.start`, `.response`,
  `.end`), so a poll started in one app is voted on in the other. The later stable
  names are read too. A poll started in Trapez takes one answer per person, as
  Element's do. One that allows several, started elsewhere, takes up to that many.
- **Counted by the MSC's rules.** Each person's latest vote counts, by when it was
  sent. A vote that names no answer of the poll cancels that person's earlier
  ones. Votes sent after the end do not count, and neither does an end from
  somebody who may not end the poll.
- **In an encrypted room** the question, the answers and every vote are encrypted
  like messages. A vote this device cannot decrypt is not counted, and the poll says
  how many of those there are rather than showing a smaller number without a word.
- **The export** ([history export](../ROADMAP.md#m3--security-and-compliance)) records
  the question, the answers and the votes as they stood. A poll that keeps its
  results back until the end is exported without its counts while it runs: an
  export is no way round what the person who started it chose.
- **Screen readers** hear an arriving poll as *Anna started a poll: Lunch where?*.
  The answers are buttons that say whether they are pressed, not radio buttons: a
  radio group moves its choice with the arrow keys, and here each choice is a vote
  sent.
- **In a thread** the poll button and `/poll` in the thread pane start the poll
  there, and *Also post to* the channel works for it as it does for a reply. A poll
  started in a thread, here or in Element, is shown in that thread and counted among
  its replies, not in the channel.

---

## Sending later

The clock beside **Send** hands the message to the homeserver, to send at a time
you choose: *Tomorrow morning* and *Monday morning* (8:00 where you are), or any
other time. Every time is shown with its time zone. The server sends it whether or
not any of your devices is online then, which is the point: written on a Sunday,
read on Monday when the working day starts. Matrix calls this a *delayed event*
(MSC4140).

Until it goes, the message is listed above the message box of its conversation,
with three choices:

- **Send now** sends it at once.
- **Edit** takes it back from the server and puts its text in the box. The server
  holds a message as it was handed over and cannot change it, so editing it means
  taking it back and scheduling it again.
- **Delete** takes it back for good, after asking.

A command such as `/topic` cannot be sent later; it does its work now or not at all.

### How far ahead

As far as the homeserver allows. It is set by `max_event_delay_duration` in
`data/synapse/matrix-rtc.yaml` (see [configuration](operations/configuration.md#what-you-might-want-to-change)), and
Trapez delivers it set to **31 days**: "in four weeks" and "on the first" both fit. A
time further ahead is refused, and Trapez names the limit the server gave. Trapez sets
no limit of its own.

If the server cannot send the message when its time comes, for instance because you have
left the conversation, it drops it and tells nobody. The further ahead a message is, the
likelier that is, so what must not be missed belongs in a calendar too.

### In an encrypted conversation

The message is encrypted when you schedule it, for the people in the conversation
at that moment, and the server holds only ciphertext. Three things follow:

- **Somebody who joins before it is sent cannot read it.** The keys went to the
  people who were there when it was written. "Send later" says so before you
  schedule.
- **The server cannot show it back.** So the browser you scheduled it in keeps
  the text, in `localStorage` under your account, to list it and to hand it back
  for editing. Signing out deletes that copy; the server still sends the message.
  On another device, or after signing out, an encrypted message waiting to be sent
  is not listed, because there is nothing to read. It is still sent at its time
  (see [security.md](security.md#where-things-are-kept)).
- **The key has to last as long as the wait.** It is handed out when you schedule, up to
  a month before the message appears. Whoever signs in on a new device in between, you
  included, needs their [recovery key](encryption.md#the-recovery-key) to read it there;
  without recovery set up, the message arrives and stays unreadable on that device. The
  further ahead a message is, the longer a key has to go missing.

In a conversation that is not encrypted, the server holds the text, and every
device of yours lists it.

## Note to self

**Note to self**, at the top of the direct messages, is a conversation with nobody but
you: for a link to read later, a draft, a list. It is made the first time you open it,
not before, and it is encrypted like every direct message, so the server holds only
ciphertext. Everything works there that works on a message elsewhere: files, editing,
threads, task lists, *Send later*.

What needs somebody else is left out: calls, invitations, polls, the member list, and
the bell, since nobody is notified of what they wrote themselves. (A
[reminder](#reminders) is the exception: it is announced because you asked for it.) `/call`, `/invite` and
`/poll` are not offered, and say why when typed.

It is the same conversation on every device of yours. On a new one, your
[recovery key](encryption.md#the-recovery-key) opens what you wrote before. A direct
message to your own name leads to it too.

Trapez records it where Matrix records direct messages (`m.direct`, under your own ID),
which other Matrix apps read as well. If somebody else is invited into the room with
another app, Trapez stops calling it a note to self and shows an ordinary conversation,
because what is written there is no longer only for you. **Note to self** then opens a new
one.

It is not a place to store files for good: what the server keeps, and for how long, is
decided by whoever runs it.

## Reminders

The bell in a message's toolbar, **Remind me about this message**, sends you a reminder:
*In an hour*, *Tomorrow morning*, *Monday morning* (8:00 where you are) or any other time,
as far ahead as [the server allows](#how-far-ahead), 31 days as delivered. Nobody else
learns of it; nothing is added to the conversation the message is in.

The reminder is a message to your [note to self](#note-to-self), which is made if you have
none yet. It says whose message it was and where, quotes up to 300 characters of it and
links to it. The homeserver sends it, so none of your devices has to be online then, and
every device shows it. Until then it is listed in your note to self, in the browser you set
it in, with *Send now* and *Delete*. To change its time, delete it and set it again.

When it arrives it counts as unread on **Note to self** in the list, also if Trapez was
closed at the time, and raises a desktop notification if you have switched those on, under
"mentions only" too. With Trapez closed there is no notification: the unread mark is what
tells you when you next open it.

What is kept, and where:

- On the server, ciphertext, as with every message to your note to self. It sees that you
  have something scheduled there and for when, not that it is a reminder or of what.
- The quote is a copy. If the message is edited or deleted later, the quote still says what
  it said when you set the reminder.
- Until it is sent, this browser keeps the text, as for
  [any encrypted message sent later](#in-an-encrypted-conversation).
- If another Matrix app made your note to self without encryption, the words of an encrypted
  message are left out of the reminder, because the server would read them there. The link
  remains.

The action is not offered where the homeserver does not support delayed events.

## Keyboard and screen readers

Every control added here carries an accessible name, because an icon button
without one is announced as "button" and tells a screen-reader user nothing.

The toolbar on a message is faded rather than removed from the page. `hidden`
would take the buttons out of the tab order entirely and nobody working from a
keyboard could ever reach them; at zero opacity they stay focusable, and the
toolbar comes into view as soon as one of them has the focus.

Both boxes for typing — editing and replying — use the same two keys as the
main message box: **Enter** sends, **Escape** gives up. A second set of rules in
the same window is a trap.

This is a floor, not a finished job. The keyboard walkthrough and the
screen-reader session belong to [M4](../ROADMAP.md#m4--usability-and-accessibility).
