# Search, notifications, mentions and typing

Four parts of [M1](../ROADMAP.md#m1--core-chat) that belong together: all four are
about finding out that something was said. This page says what each of them does
today, what it deliberately does not do, and what is different in an encrypted room.

Everything stateless here lives in
[`@trapez-project/matrix-core`](https://github.com/trapez-project/trapez-matrix-core)
— the modules `search` and `notifications` — because the archiving service will have
to answer the same questions in Node, with no browser anywhere near it. What is left
in this repository is the screen and the live connection.

---

## Search

Press the magnifier beside the name at the top of the channel list (its name
for a screen reader, and its tooltip, is **Search messages**). From the keyboard: **Ctrl+K** (**Cmd+K**
on a Mac) opens [quick access](keyboard.md#quick-access); type the words and press
**Enter**, and when no conversation or action fits, that searches for them.
You can narrow a search to one channel or conversation, and to one person.

A result opens at the message, not at the bottom of its channel. Most of what anybody
searches for is older than what the channel has loaded, so a result taken only to the
channel left them scrolling up for what they had just found. Clicking one does what
opening a link to the message does ([README](../README.md), *Links to a message*): the channel
opens, older history is fetched until the message is there, and it is scrolled into
view; a reply in a thread opens in its thread. If the message is further back than one
go fetches, or no longer there, a line above the conversation says which.

### Where the searching happens

On the homeserver. A channel opens on its last thirty events and fetches more only as
somebody scrolls up, so most of what anybody wants to find has never been loaded into
this browser. The request goes to Matrix's `/search` endpoint and Synapse answers it
from its own full-text index.

Two consequences worth knowing:

- **Your homeserver can switch search off.** If it has, the panel says so rather than
  showing an empty list.
- **The homeserver sees the search term.** It is your homeserver — the same one that
  stores every message — so this is not a new disclosure. It is worth stating anyway.

### What search does not find: encrypted rooms

Conversations and private channels are encrypted end to end
([doc/encryption.md](encryption.md)), and a homeserver cannot index what it cannot read.
In an encrypted room it holds ciphertext, so its search through that room returns
**nothing**: no error, no warning, simply no results. A search panel that showed an
empty list there would be telling the user something false.

So the panel says it: under the results, a line counts the encrypted conversations
that were not searched, because the server cannot read them. Every search result
carries `unsearchableRoomIds`, the rooms the search could not look inside, and that
line is drawn from it.

Searching an encrypted room is **planned**
([M3](../ROADMAP.md#m3--security-and-compliance)), through an index this device builds
as it decrypts. The seam is there: which search runs is an argument, not a hard-coded
call. `serverSearch` is what runs today; `localSearch`, the same search over the
messages the client already holds, is written, tested and exported. What it lacks is
the supply: this client holds only the last thirty or so events of a room until
somebody scrolls further back. A searchable index the server could read is not the
answer, because it is the thing encryption exists to prevent.

---

## Desktop notifications

### Permission is asked for when you ask for notifications

Open **Profile Settings** — the gear beside your name at the foot of the channel list,
or *Profile Settings* in the menu behind your picture — and, under **Desktop
notifications**, choose **Notify me about every message** or **Only when I am
mentioned**. The browser's permission prompt appears at that moment. The choice takes
effect at once; it does not wait for the dialog's *Save*, which is for your name and
picture. In [quick access](keyboard.md#quick-access), *Notification settings* opens the
dialog with the focus on them.

The one other moment is the first call. Starting or answering a call on a browser
that has never been asked asks once, so that the next call can be heard in a tab
nobody is looking at ([calls.md](calls.md#ringing)). It asks only for the browser's
permission: message notifications stay off until they are chosen in the profile
dialog. And it asks once per browser, whatever the answer — closing the question
counts as an answer.

This is deliberate. A site that asks on page load, before the visitor has expressed
any interest, gets "block" — permanently, from most people — and both Chrome and
Firefox now penalise sites that do it. Trapez therefore never calls
`Notification.requestPermission()` outside a control somebody operated, and the call
asks during the click itself, before it does anything else: Firefox and Safari take
the question only then.

The notification settings used to sit behind a bell at the top of the channel list, in
a panel whose last line muted whichever channel was open. Nobody found that switch in
testing, so the two were taken apart: the notifications are about your account and
moved to the profile dialog, and muting moved to the conversation it mutes (see
[Muting a channel](#muting-a-channel)).

### Nothing is sent anywhere

Trapez registers **no pusher and no push gateway**, and the production proxy refuses
one from another Matrix app as well, unless the operator sets `TRAPEZ_PUSH=on`. The
notification is raised by the
browser tab that is already open, from the `/sync` stream it is already running. No
message, no room name and no user identifier is handed to a third party, which is what
[admin-configuration.md](admin-configuration.md) promises and what makes that promise
worth keeping.

The cost is honest: notifications only arrive while a Trapez tab is open. A phone that
buzzes with the application closed needs a push gateway, and a push gateway is a third
party. That trade is not being made quietly.

### What is announced, and what is not

A message raises a notification unless one of these is true:

- you sent it yourself;
- the room is muted;
- the room is on screen and the window has the focus;
- it is an edit of an earlier message — announcing one would notify a second time
  about something already read;
- you chose *mentions only* and it does not name you.

### A notification in an encrypted room

The notification is raised by this browser, from a message this browser has
decrypted, so in an encrypted room it reads as it does anywhere else:
`Anna: the lift is stuck again`. Nothing outside the browser sees the text on the way,
because there is no push gateway in the path (see above).

An encrypted message is announced once it has been decrypted, not as it arrives: the
first moment it is known only as `m.room.encrypted`, and announcing it then would say
less than the reader is owed a moment later. The key that opens it travels separately
and now and then arrives a moment after the message, so one that fails to decrypt
waits five seconds for it. When no key comes, the notification has no text to show and
reads `New message from Anna`, never the error that stands in for the message. With
*mentions only* chosen, such a message is not announced: nothing in it can be read to
say whom it names.

Notifications are written in the language the interface is in.

### Muting a channel

The bell beside the name at the top of a channel or conversation mutes it. Its name
and tooltip say what pressing it will do — **Mute this channel**, or **Unmute this
channel** once it is muted (*conversation* in a direct message) — and a muted one shows
the bell struck through. The struck-through bell also appears beside its name in the
channel list, and a screen reader hears *muted* after the name. Quick access offers the
same action for the open conversation.

Muting writes a room-scoped push rule on your account — a rule with an empty action
list, which is Matrix's way of saying "do nothing about this room". Because it lives
on the homeserver and not in this browser, it holds on every device you sign in from.
A muted channel still rings when a call starts in it, silently
([calls.md](calls.md#ringing)).

---

## Mentions

Type `@` in the message box and the people in the room are offered. Arrow keys move
through the list, **Enter** or **Tab** picks one, **Escape** dismisses it. While the
list is open, Enter completes the name instead of sending the message.

### Does a mention actually notify?

Yes. A mention is recognised on the receiving side in two ways:

1. **`m.mentions`**, the list of user IDs the Matrix specification asks a sender to
   attach. Where a message carries one, it is believed exactly: once a sender has said
   who they meant, guessing from the text would contradict them.
2. **The written form** — `@alice`, `@alice:example.org`, or the display name as a
   whole word — for messages that carry no such list. That is not a shortcut; it is
   what the homeserver's own `.m.rule.contains_display_name` and
   `.m.rule.contains_user_name` push rules do.

**Trapez does not yet attach `m.mentions` to the messages it sends.** The second path
is what makes a mention work today. Adding the first is a change to the sending path
in `frontend/src/matrix/messages.ts` and is not part of this change; the reading side
is already written and tested, so the day it is added, nothing here has to change.

In an encrypted room `m.mentions` is encrypted with the rest of the message, so the
homeserver cannot see whom a message names, and its own push rules cannot match the
text either. This client recognises a mention in the message it has decrypted, so a
mention notifies in an encrypted room as it does in an open one, as long as this
browser is open: a notification never comes from the server.

---

## Typing indicators

While somebody is writing, the people in the room see so above their own message box.

`m.typing` is an **ephemeral** event: it is never stored, never part of a room's
history, and gone after a reload. There is nothing to migrate and nothing to export.

The server is told at most once every five seconds, however fast anybody types. The
naive implementation sends one request per keystroke, which is one HTTP round trip per
character for every person in the room. Matrix's answer is the timeout the event
carries: the homeserver keeps showing somebody as typing until it expires, so a client
only has to speak again shortly before it does. Four seconds after the last keystroke,
and the moment a message is sent, Trapez says the person has stopped.

---

## Where the code is

| What | Where |
|---|---|
| Building the `/search` request, reading the answer, the local fallback | `search` in `@trapez-project/matrix-core` |
| Whether to announce an event, and what the announcement says | `notifications` in the same library |
| Finding and completing a mention, and recognising one | the same module |
| Muting: the push rule, reading it back, writing it | the same module |
| The search panel, the notification settings, the bell that mutes a conversation, the mention list | `frontend/src/components/` (`SearchPanel`, `NotificationSettings`, `ChannelBell`, `MessageInput`) |
| The live connection — typing, listening, asking permission | `frontend/src/hooks/` |

See [testing.md](testing.md) for how each layer is tested, and
[ROADMAP.md](../ROADMAP.md) for what is still ahead.
