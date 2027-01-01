# Calls

> **Voice and video calls work, screens can be shared, and a call rings.**
> The call button in a channel's header starts or joins a call, the bar
> across the top of the window shows who is in it and carries the pictures,
> and the call survives walking into another channel. Starting one rings
> everybody else in the channel, wherever they happen to be looking.

## Starting a call

The button sits in the channel header, next to the invite button, and says what
pressing it will do:

| It says | Because |
|---|---|
| **Start call** | Nobody is in a call in this channel |
| **Join call · 2** | Two people are already in one |
| **Leave call** | You are in it |

You are in one call at a time. Starting or joining one while you are in a call
somewhere else asks first, naming both: *Leave and switch* hangs up there and
goes to the new one, *Stay in this call* changes nothing. That holds for the
button, for quick access and for `/call`. Answering a call that rings switches
without asking, because *Answer* was pressed for that call and the caller is
waiting.

A call is still a place in the channel that people walk into, the way Slack's
huddles work: the button is always there, and joining one that is already
running needs no invitation. Ringing is what the first person into a call adds
on top — see [Ringing](#ringing) below.

While you are in one, the call is drawn in one of three shapes, depending on
how much room the screen has:

- **The band.** On a laptop, a desktop or a tablet, a band runs across the top
  of the window with the pictures, the channel's name, who is in the call and
  a row of buttons. It stays there when you walk into another channel — the
  call is not tied to what you are looking at — and the channel's name turns
  into a button that takes you back.
- **The whole screen.** On a phone, held upright or turned on its side, the
  call takes the whole screen. The pictures fill it, and the buttons float
  over them at the bottom as round, see-through buttons over a dark fade,
  the way phone calls everywhere look; the channel's name and the way back
  to the conversation sit at the top. The conversation behind it is out of
  reach until the call is made small, and a screen reader does not wander
  into it either.
- **The strip.** *Back to the conversation* makes the call small: one line
  at the top with the channel's name, the microphone, *Show the call* and
  *Leave*, and the conversation below it to read and write in.

"A phone" is a screen narrower than 640 pixels or lower than 480: an iPhone
upright is the first, the same iPhone turned on its side the second. As a
band, upright the controls did not fit at all, and turned they were a jumble
of wrapped buttons over a sliver of video. A tablet either way round, and a
laptop with a short window, have room for both and keep the band.

The buttons carry the pictures every call uses — a microphone, a camera, a
screen, a red receiver to leave — rather than words, because the words were
what made the band too wide. Each keeps its words as its name: a screen reader
reads them, and they show as a tooltip. Choosing a microphone or a camera, when
the machine has more than one, sits behind one button, *Microphone and camera*,
and this device keeps the choice for the next call
([below](#choosing-a-microphone-and-a-camera)).

A control drawn past the edge of the screen cannot be reached at all, because
the page never scrolls sideways; on an iPhone that used to be *Mute* and
*Leave*. Two browser tests check it. One turns the camera on, narrows the
window to 320 pixels, the width WCAG 1.4.10 asks for, and checks that every
control of the band is on screen. The other holds a phone upright and turned,
and checks that the call fills the screen, the other person large, yourself
in the corner, and every button on the picture.

Three things the bar says out loud, because they are the questions people ask:

- **Who is speaking.** Each person is listed as speaking, muted or listening,
  and a screen reader is told the same thing rather than being left with a
  coloured dot.
- **When the browser is holding the sound back.** Safari in particular refuses
  to play audio a person has not asked for. Rather than a silent call, the bar
  offers a *Let the sound through* button.
- **What went wrong**, in a sentence, with no error codes and no mention of
  LiveKit or MSC numbers. A person who cannot start a call needs to know
  whether to check their microphone, reload the page or ask an administrator.
  When the call could not start at all, the bar stays up with only that
  sentence and a *Dismiss* button, until it is put away or the next attempt
  replaces it. It used to vanish with the failed call, reason and all, so a
  media server that could not be reached looked like being thrown out of the
  call for nothing.

Two of those sentences are easy to confuse, and they send the reader to
different places. *The media server could not be reached* is said only when
it gave no answer; then the network, a firewall or the server itself is where
to look. When it answered and said no (a pass it would not take, a room that
had gone, a version that does not speak this protocol) the bar says the server
turned the call away, and that this device reaches it. They used to be one
sentence: on the test instance a call that failed over a phone's mobile
connection was blamed on the connection, when the media server had answered
within a fifth of a second.

One refusal is not passed on at all. The token service opens a call's room
when it hands out a pass, and the media server closes the room once it has
been empty for twenty seconds (LiveKit's departure timeout). A call started
again in that second, which is about as long as *we got cut off, call me
again* takes, gets a pass for a room that has just gone, and the media server
answers *requested room does not exist*. The client then asks for a fresh
pass, which opens the room again, and joins with that. It does so once: a
second refusal is a real one, and is said.

### Choosing a microphone and a camera

What is chosen behind *Microphone and camera* is remembered on this device,
and the next call starts on it. A laptop with a headset and a camera on the
monitor used to start every call on the built-in pair, and whoever sat at it
chose the same two again in every call. A phone hardly needs this, since it
starts on its front camera by itself.

- **Only where it is plugged in.** A remembered device that is not there
  leaves the call on the browser's default, exactly as before anything was
  remembered, and nothing is said about it. The choice is kept for the day the
  device is back. Choosing *Default microphone* or *Default camera* forgets it.
- **The microphone is set before it is opened**, so the remembered one is the
  only microphone the call opens. A browser that hands out its devices only
  once one has been allowed, as Safari does on every visit, cannot be matched
  before that. There the call starts on the default and moves to the
  remembered microphone a moment later, once the browser has said which
  devices it has.
- **The camera stays off.** Remembering a camera does not turn it on: a call
  still starts with the camera off ([Cameras](#cameras)). The camera is picked
  when **Turn camera on** is pressed, from what is plugged in then: the
  remembered one if it is there, the default if it is not.
- **A choice in the call comes first.** A device chosen during a call is used
  at once, and is what the next call remembers. A microphone in use is not
  changed behind anybody's back: plugging the remembered one in during a call
  does not move the call to it.
- **Asked for exactly.** A device asked for less firmly is only a suggestion,
  and Chromium was seen to open its own default instead; the picker would
  then name a device that is not the one in use. *Default* is the exception,
  and is asked for as the browser's choice. Asking for it exactly, as the
  client used to, asked for a device without an id, which the browser
  refuses, so choosing *Default* in a call failed.
- **Per account, in this browser.** In `localStorage` as
  `trapez.call.devices.v1:<user id>`, holding the browser's ids for the two
  devices and not their names, and deleted when the account signs out here
  ([what the browser keeps](security.md#where-things-are-kept)). Never in the
  account on the server: a browser's id for a device names nothing on any
  other machine, and what the server can read stays neutral.

There is no choice of speaker in a call, so there is none to remember: the
sound plays wherever the system sends it.

## Cameras

The camera is off when a call starts, always, and stays off until somebody
presses **Turn camera on**. Nobody's camera is opened on their behalf.

That includes listing the cameras for the picker. A browser hands out the
devices without their names until one of them has been allowed, and LiveKit,
asked for the list, opens the camera for a moment to get the names. For a
while every call did that as it connected, a voice call too: Safari asked for
the camera at the start of every call, and Chrome, where the camera had never
been allowed, asked for it and lit the camera's lamp. The list is now made
without asking. Until a camera has been on, the picker numbers the cameras
instead of naming them, and Safari, which lists nothing usable before
permission, shows no picker; turning the camera on lists them again with
names.

**Safari asks again on every visit.** That is Safari's default and nothing a
page can change: a page can ask for permission, never grant it to itself. To
stop the question for a Trapez server, open the site settings in Safari
(*aA* in the address bar on an iPhone, *Settings for this website* on a Mac)
and set the camera and the microphone to *Allow*.

Only cameras that are on get a tile. Somebody taking part in sound alone stays
in the row of names below, where they were before video existed — an empty
rectangle with a name in it would take space from the people who can actually
be seen, and in most calls most people are not on camera. When nobody has a
camera on, there are no tiles at all and the call looks exactly as it did
before.

Who is on camera is also said in words, in the row of names, because the tiles
are no use to somebody who cannot see them.

### Blurring the background

**Blur background** in the call bar blurs everything behind the person on
camera. It is a switch, and it can be set before the camera is on. Then the
camera is published only once the blur is on its picture, so nobody receives
a single unblurred frame. If the blur cannot start on this device, the camera
stays off and the bar says why. Turning the blur on while the camera is
already running changes the picture where it is; what the others saw before
that, they saw. The choice is kept in this browser, not in the account: it
depends on the room behind the camera and on what the machine can do, and
*"blurs their background"* in account data would tell whoever runs the server
something about a person's home.

How it works, and what it costs:

- **On the device, nowhere else.** LiveKit's background processor
  (`@livekit/track-processors`) runs Google's MediaPipe image segmenter on
  each frame to find the person, and blurs the rest on the graphics card. No
  picture leaves the device for this.
- **Everything from this server.** Left alone, the library loads MediaPipe's
  WebAssembly from jsDelivr and the model from Google's storage. Trapez never
  leaves it alone. The build copies the WebAssembly out of the installed
  `@mediapipe/tasks-vision` package, so it is what the lockfile pinned, into
  `/mediapipe/tasks-vision-<version>/`. The model is
  `frontend/src/assets/selfie_segmenter.tflite`.
- **The model is a file of weights, not source.** It is Google's selfie
  segmenter (Apache 2.0), 250 KB, from the `float16/1` release. Nobody can
  rebuild it or read it, only trust it, so its SHA-256 is pinned in
  `src/utils/backgroundBlur.ts` and a unit test fails when the file changes.
  See [NOTICE](../NOTICE).
- **About 9 MB, once.** The first blur on a device fetches the WebAssembly
  (about 3 MB compressed) and the model. A browser keeps both after that.
  Nothing is fetched until somebody blurs, and the library's own code is
  loaded only then too. Only MediaPipe's build with WebAssembly SIMD is
  shipped: every browser that can blur at all has SIMD. Neither build uses
  threads, so the page needs no cross-origin isolation for it.
- **It needs a graphics card.** Segmenting a frame takes a graphics card a
  few milliseconds. Without one — a virtual desktop, a VM, a machine whose
  driver the browser does not trust — WebGL is drawn by the processor
  (SwiftShader, llvmpipe, Windows' basic display driver). Measured there, the
  page stopped answering for half a second to three seconds at a time, and
  leaving the call took half a minute. So on such a renderer the switch is
  not offered at all.
- **And it watches itself.** The names of software renderers are a list, and
  the next virtual graphics adapter will not be on it; some browsers do not
  give the name at all. So while the blur runs, the client times each frame.
  When three frames in a row hold the page for more than a quarter of a
  second, the first two not counted, the camera goes off and the bar says the
  device is too slow. It goes off rather than on unblurred: whoever chose the
  blur chose not to be seen without it. The browser remembers the verdict
  (`trapez.call.blur` set to `slow`), and where the switch was, the bar
  shows **Blur too slow here: try again**. The camera can be turned on again
  plainly. After a driver update, say, that button takes the verdict back
  and the blur is offered again.
- **Which browsers.** It needs WebGL 2, `OffscreenCanvas` and `VideoFrame`:
  current Chrome, Edge and Firefox, and Safari from 16.4. Where these are
  missing, the switch is not shown. It is tested automatically in Chromium
  only, on a software renderer: first as itself, where the switch must be
  missing, then disguised, where the watch must turn the camera off. The
  speed of a real machine is not measured; see
  [the table below](#browsers-we-have-actually-tried).

Virtual backgrounds, a picture instead of the blur, are not built.

### Sharing a screen

**Share screen** hands the job to the browser, which asks the person what to
show — a window, a tab, the whole display. That picker belongs to the browser
and no page can pre-answer it, which is the point: nothing can start showing
somebody's screen on their behalf.

Closing the picker without choosing is an ordinary answer and produces no
error message. An interface that tells somebody off for changing their mind
is one whose warnings people stop reading.

A shared screen takes the stage, and the cameras move to a strip beneath it:
what is on somebody's screen is what the call is about while it is there, and
leaving it the size of a face would be the wrong way round. It is drawn whole
rather than cropped to fit, because a screen with its edges cut off is a
screen with the toolbar missing.

Sound from the shared screen is not carried. Only Chromium-family browsers
can capture it at all, and only for a tab; promising it would mean promising
something most people would not get.

### How the tiles are arranged

Three layouts, in this order:

1. **Somebody is sharing a screen** — the screen takes the stage.
2. **Six cameras or fewer** — everybody the same size. This is the ordinary
   case and the one people expect: a meeting of equals should look like one.
3. **More than six** — one person on the stage and the rest in the strip.

Past six, faces in a grid are too small to read anybody's expression, and the
connection is carrying pictures nobody can use. The alternative — equal tiles
spread over several pages, as most conference tools do — was not taken,
because this stage is a band above a conversation rather than a room of its
own: a page nobody is looking at is a person hidden behind a click.

Who stands on the stage is deliberately **sticky**. Handing it to whoever is
loudest at this instant makes it jump on every "mhm", which is the thing
people complain about in other clients. So somebody speaking takes it,
somebody already holding it keeps it while they are still talking, and in a
silence nothing moves. Before anybody has spoken it goes to whoever joined
first — which is usually the person who called the meeting, and costs
nothing, because the join time is already in the membership event.

Rank is deliberately not used. A channel's moderator is not necessarily the
person worth looking at, and putting the hierarchy of a room on the screen is
a decision about an organisation that a chat client should not be making.

On a phone, where the call is the whole screen, the arrangement every video
call on a phone has taught people applies instead: the person you are talking
to fills the screen and you are a small picture in the corner. A shared screen
fills it ahead of anybody's camera. With nobody else on camera your own
picture fills it, as a mirror while you wait. With several others they share
the screen equally, and past six whoever is speaking fills it, held in the
same sticky way as on the band.

### Where the quality comes from

The media server sends each person's picture at several resolutions at once,
and two LiveKit settings decide which one anybody actually receives:

- **adaptiveStream** asks only for the resolution the `<video>` element on
  screen is really showing. A face in a small tile is not sent as 720p.
- **dynacast** stops the *sending* side from producing a resolution that
  nobody is subscribed to.

Both are on. Without them a call with eight cameras saturates a domestic
connection for everybody in it.

The thing to know about adaptiveStream is how it fails. It decides from the
elements in the page, so an element that is hidden, of zero size, or scrolled
out of view has its picture **paused** — correctly, and silently. If a tile is
ever black with no error, that is the first thing to suspect, and it is the
kind of fault that does not appear in a test with two browsers on one machine.
The browser test therefore checks `videoWidth`, which stays at zero until a
frame has actually been decoded, rather than merely checking that a tile is
on the page. The manual checklist below has the rest.

Neither setting touches audio: both are about video tracks, and the two
voice-call browser tests still pass with them on. That is worth saying because
turning them on changed something for every call, including the ones with no
camera in them.

## Two things the browser insists on

**The page has to be secure.** `https://`, or `localhost`. On any other origin
a browser withholds both the microphone and `crypto.subtle`, and the second one
is the nastier of the two: the SDK needs SHA-256 to work out who a call
membership belongs to, so without it *every* membership fails to parse and the
call connects to a room it believes is empty. Two people would sit in the same
call, each seeing nobody. The client therefore checks `isSecureContext` before
it starts and says plainly that the page has to be opened over `https` or on
`localhost`, rather than letting that happen.

This is why the browser tests reach the frontend as `http://localhost:5173`
even though it runs in another container: the Playwright container shares the
frontend's network namespace. Chromium's
`--unsafely-treat-insecure-origin-as-secure` was tried first and does nothing
under Playwright.

**The page has to be allowed to ask.** Secure is not sufficient: a
`Permissions-Policy` response header can forbid the camera and the microphone
outright, and an empty allowlist — `camera=()` — means *no origin at all*,
this page included. A browser then refuses `getUserMedia` without showing a
prompt, because there is nothing to prompt about.

The production image shipped exactly that for the whole of M2. On a real
deployment Chrome joined calls muted and blind, never asked, and the client
reported "No microphone was available" — blaming the hardware for a permission
it had never requested. Screen sharing worked, which made it look like a
device problem rather than a policy one: `display-capture` was not on the list
and fell back to `self`.

The header in `deploy/security-headers.conf` now reads
`camera=(self), microphone=(self), display-capture=(self)`, and
`scripts/check-image.py` fails the build if any of the three is taken away
again. Nothing like this can be caught by the browser suite, which runs
against the development server: the development server sends no such header.
If you put another proxy in front of Trapez, this is the header to check
first when calls are silent.

**The channel has to allow it.** Saying "I am in this call" is a Matrix *state*
event, and a channel demands moderator level for those by default. Everybody
who was invited rather than inviting is level 0, so their membership is
rejected — silently, as far as the person can tell: they appear to join, hear
nothing, and nobody else sees them.

So the first person to start a call in a channel lowers that one permission,
for both names the event goes by (`org.matrix.msc3401.call.member` and
`m.rtc.member`), and changes nothing else about the channel's settings. It
happens once per channel and needs somebody who may change them — usually
whoever made it. Anyone else who gets there first is told to ask them. A
channel that already allows calls at some level is left alone, including one
where somebody deliberately set it to 25.

## What carries what

Matrix is good at saying who is in a conversation and bad at carrying sixty
frames a second. So the two jobs are split, and the split is the whole design:

| | Carried by | Visible to the homeserver |
|---|---|---|
| Who is in the call, and when they joined or left | Matrix, as `m.rtc.member` state events | Yes — it is ordinary room state |
| The audio and the video | LiveKit, over its own connection | No |

LiveKit is a **selective forwarding unit**. Each participant sends their audio
and video once, to the SFU, which forwards it to the others. A call with six
people therefore needs six connections rather than thirty, and a laptop on a
domestic connection can take part in a meeting it could not otherwise carry.

The cost is that the media passes through a server. That server is yours: it
runs in the same stack as the homeserver, and no part of a Trapez call travels
through anyone else's infrastructure. Element stopped offering a free shared
backend for other people's homeservers in April 2025, but that is not why we
self-host — it is the same reason the homeserver is self-hosted at all.

## Ringing

The first person into a call rings the channel. Everybody else sees a panel
across the top of the window — above the call bar, where it cannot be missed —
saying who is calling and from where, with **Answer** and **Decline**. Only
the first person rings: somebody joining a call that is already running
announces nothing, because the people in it can already see them arrive.

### Ringing in an encrypted room

In an encrypted room the ring is encrypted like everything else, and it
arrives sealed: the client first hears of an event of type `m.room.encrypted`
and only learns that it is a ring once the event has been opened, a moment
later. Trapez looks at a ring at both moments. The first look is for rooms that
are not encrypted, the second for those that are, and a ring seen twice rings
once. Whether it rang into a running call (below) is judged by when it was
sent, not by when it was opened, so both looks give the same answer.

Until this was put right, a call in an encrypted conversation never rang:
no panel, no sound, no notification. The call showed up in the history and in
the header's *Join call*, which are drawn later, by code that reads the opened
event. Found on the test instance: the same iPhone rang for a call in an open
channel and stayed silent for one in an encrypted conversation. The browser
test *a call in an encrypted conversation rings on the other side, too* fails
without the second look.

### Joining late, in an encrypted room

"The first person" is decided by the device that joins: it rings when it sees
nobody else in the call. In an encrypted room that can be wrong. A membership
is encrypted like a message there, and a message can only be read by the
devices that existed when it was sent. A device that signs in after the call
began has no key for the memberships of the people already in it. To that
device the call looks empty, so it rings the room as if it were starting the
call, and it shows nobody but itself. Found on the test instance: a laptop
started a call, a phone signed in a minute later as a new device and joined,
and the laptop's history then said *Missed call from* the person who had just
joined it.

Two things put that right:

- **Whoever is in the call sends their membership again** when somebody joins
  whom their last sending did not reach. A new event's key goes to every device
  that exists at that moment, the latecomer's included, so about a second
  later the latecomer sees everybody who was there. This happens only in
  encrypted rooms, and only for people who arrived after the last sending, so
  a two-person call costs one extra event. The membership carries the time its
  member joined (`chat.trapez.joined_ts` in its application data), because a
  membership sent again is a new event, and without it the person who had been
  there ten minutes would look as if they had just arrived.
- **They also send it again when a new device appears in the room**, before
  that device joins anything. A device that has only signed in is not in the
  call, so the first rule never fires for it, and without a membership it can
  read the call does not exist for it: it offers *Start call*, and starting
  one puts the person into the call that was running all along. Found on the
  test instance with a phone that signed in while a laptop sat in the call.
  The encryption says when it learns of a device of somebody in the room, a
  second or two after the sign-in; whoever is in the call then sends their
  membership again, and the new device sees the call and who is in it. One
  event per new device and person in the call, and only in encrypted rooms.
- **A ring into a call somebody else was already in is not a call.** It is
  drawn as nothing and rings for nobody: no *is calling*, no *missed call*, no
  *started a call*. Somebody else means another person or another device. A
  member counts if they had joined before the ring, had not left again by then,
  and their membership had not run out.

The ring is still sent, because the device that sends it cannot know better
when it joins. Everybody who can read the earlier membership hides it, and that
includes the ringing device itself as soon as the membership reaches it again.
For that second or so it shows *You started a call* in its own channel.

The panel is not the whole of it, and for a while it was. A call tried between
a laptop and a phone showed the panel and did nothing else: no sound, nothing
in either system's notifications, and so a call that rang for a minute behind
three other tabs and was never seen. A ring you only notice if you are already
looking at the window is not a ring. Three things now happen together:

| | What it is for |
|---|---|
| The panel | Says who and from where, and carries the two answers |
| A sound | Two alternating tones, repeating until the ring stops. Generated in the browser, not played from a file: nothing is fetched, nothing is licensed, nothing is added to the image |
| A notification | The system's own, so a call reaches somebody whose window is behind others |

Neither the sound nor the notification is guaranteed, which is why the panel
is never allowed to depend on them. Where one of them is missing the others
carry on without comment.

- **The sound needs a tap first.** Chrome lets a page make sound once somebody
  has clicked anything on it, however long ago. Safari — and every browser on
  an iPhone, which are all Safari underneath — lets sound out only *while*
  somebody is touching the page, and a call arrives when nobody is. So the
  client keeps one audio context for the whole page, wakes it on every tap,
  and plays the ring through that one. In practice: on an iPhone, a call rings
  aloud if you have touched Trapez since you opened it or came back to it —
  confirmed on a real iPhone. That confirmation was made with the ring switch
  set to silent, so on that iPhone Safari let the ring through the switch —
  unlike a phone call, which the switch silences. Trapez does nothing either
  way about the switch, and whether it should follow it is open
  ([TODO.md](../TODO.md)).

  When the browser is holding the sound back, the call bar says so: *Ringing
  silently: tap anywhere to hear it*, and the first tap lets the ring play at
  once. That line exists because of a test call that rang in silence: the
  iPhone had been left alone for a minute and a half, put the page to sleep,
  woke it again 3.5 seconds before the call arrived — and nobody had touched
  it since. Without the line, a phone that rings silently and a phone that
  cannot ring look exactly alike. Trapez also tries to wake the sound when the
  page comes back into view; WebKit may refuse that, since it is not a tap,
  and the line is there for when it does.
- **The notification needs permission.** The browser is asked the first time
  you start or answer a call on it, and when you choose notifications in the
  profile dialog — never at any other moment, and the first call
  asks only once, whatever the answer
  (see [search-and-notifications.md](search-and-notifications.md#permission-is-asked-for-when-you-ask-for-notifications)).
  Found on the test instance: the iPhone rang the laptop, and the laptop showed
  nothing in the system until its browser settings were changed by hand. The
  ring needs the browser's permission, not message notifications, and nothing
  had asked for it on the way to a call. A browser that
  refused, or whose question was closed unanswered, shows the panel and plays
  the sound but raises nothing in the system. Safari on iOS offers no
  notifications to a page in a tab at all — only to a web app added to the
  Home Screen, which Trapez is not yet.
- **Nothing rings on a phone that is locked, or with the browser in the
  background**, because the page is not running then. Ringing it would take a
  push gateway, and that trade is deliberately not made — see
  [search-and-notifications.md](search-and-notifications.md#nothing-is-sent-anywhere).

**A muted channel rings silently**: no sound, no notification, panel as usual.
Muting a channel says *stop interrupting me*, which is not the same as *hide
calls from me* — and a call that was hidden outright would be one nobody could
answer, which is a worse surprise than a quiet one.

A ring stops for four reasons, and all four matter:

| It stops when | Because |
|---|---|
| It is answered | You are in the call |
| It is declined | A decline event goes back, so the caller sees the answer and your other devices stop ringing |
| Sixty seconds pass | Nobody is near the machine |
| The call empties out | The caller hung up before anybody picked up |

The last one is ours rather than the specification's, and it is here because
of a gap described under [What a ring is made of](#what-a-ring-is-made-of).

Only ever one ring is shown at a time, the one that has been waiting longest.
Two calls at once is rare; a stack of ringing panels would turn a rare moment
into a confusing one, and the second ring is still there afterwards.

### What a ring is made of

Three events, none of which existed in the client before:

| Event | What it does |
|---|---|
| `org.matrix.msc4143.rtc.slot` | Opens the call. A state event, and the thing a ring points at: a ring to a call that does not exist is refused by every client |
| `org.matrix.msc4075.rtc.notification` | The ring itself |
| `org.matrix.msc4310.rtc.decline` | Saying no, as a reference back to the ring |

The homeserver needs `msc4143_enabled`, `msc4354_enabled` and `msc4075_enabled`
under `experimental_features`. They are set in `rtc-config/matrix-rtc.yaml` for
development and in `e2e/synapse-test.yaml` for the tests. Without them a call
can be joined but never announced, and the failure is silent on both sides.

**Whether somebody should be rung is decided by the SDK, not by us.** There are
eight rules — is it mine, has it expired, does it name me, is the call open, am
I already in it, did I decline it, did I leave after it was sent, is it the
current one — and `parseCallNotificationContent` applies all eight. Restating
them here would mean maintaining a second copy that can disagree with the
first.

### What this costs, and the one thing that does not work yet

Ringing needs memberships published as **sticky events** (MSC4354), which also
means they go out as `m.rtc.member` rather than the older
`org.matrix.msc3401.call.member`. The SDK's own note on the option reads
*"not all clients will support it"*, and that is accurate: a Trapez user and an
Element user in the same room may not see each other in a call. That was a
deliberate choice. Federation in Trapez means server to server; the client is
ours, and holding the older format to stay compatible with somebody else's
client would mean never ringing at all.

**The ring itself is not actually delivered as a sticky event**, and that is a
bug in matrix-js-sdk 45.4.0 rather than a decision. `_unstable_sendStickyEvent`
passes the sticky duration as a query parameter, but an event carrying a
relation is routed through the client's send scheduler, which drops the query
parameters. The ring and the decline both carry a relation; the membership
events do not, which is why those are sticky and these are not. Reproduced down
to two sends that differ only in the relation:

```
no relation:   msc4354_sticky = {"duration_ms":60000}
with relation: msc4354_sticky = undefined
```

Two consequences, both small and both known:

- A device that was offline when the ring was sent does not ring when it comes
  back. A ring lasts sixty seconds, so this matters less than it sounds.
- A ring cannot be withdrawn. Hence the fourth rule above: we watch the call
  instead, and stop ringing when nobody is in it.

When the SDK is fixed, neither rule has to be taken out — both become
belt and braces rather than the only thing holding it up.

### What a call leaves in the room

Sticky events are timeline events, not state, so a call writes into the
room's history and stays there. Each device that joins sends one membership
event, each leave sends one more (the delayed leave firing, or an explicit
goodbye), and the first person in sends the ring. A two-person call comes to
about five events. A morning of failed attempts on the test instance came to
twelve. That is the protocol rather than a leak, and it is not worth
shrinking: the older membership format would have used state events, but
ringing needs the sticky one.

In an encrypted room those events are encrypted like everything else. A device
that can read the room shows none of them as messages; the ring alone becomes
a line in the channel, described below. A device that cannot read them — a new one without recovery, or one that lost
its keys — used to draw each of them as a message it could not open. It now
leaves them out by what stays in the clear: the sticky marker, and the
relation the ring carries
([doc/encryption.md](encryption.md#a-message-this-device-cannot-read)).

### What a reader sees afterwards

Each ring stays in the channel as a line between the messages, with the time:

| For the person reading | The line says |
|---|---|
| They started the call | *You started a call* |
| It is still ringing | *Anna is calling* |
| They joined while it rang | *Call from Anna* |
| They declined it | *Call from Anna, declined* |
| None of these, and the ring is over | ***Missed call from Anna***, marked |
| Somebody else was already in the call when it rang | nothing ([joining late](#joining-late-in-an-encrypted-room)) |

"Video call" in place of "call" when the caller set out with the camera.

Nothing is sent for it. The line is worked out from what the room holds
already: the ring, the memberships and the declines. A ring is over when its
lifetime runs out (a minute, never more than the two MSC4075 allows), or the
moment the caller leaves, as the ring on screen stops then too. Joins and
declines are sticky events, which after a gap in the sync arrive only in the
room's sticky section, so that is searched as well. Otherwise a call answered
on a laptop that then slept would be drawn as missed.

A membership has two names and two ways to leave. The SDK sends the stable
`m.rtc.member`, while its constant still names the unstable one, and a sticky
membership leaves by saying `membership: "leave"`, because a sticky event
cannot be emptied the way a state event is. Both names and both ways count.

The line is not a message. It has nothing to reply to, react to, edit or
quote, so it has no controls. It is read aloud as "Anna started a call."
The export records it as the fact that the sender started a call, and not
what the person exporting did with it: an export is a record of the channel,
not of one reader.

## Who is allowed to hear a call

This is the part worth reading twice, because it is the answer to "can somebody
listen in".

A LiveKit server accepts nobody without a signed token. Tokens are issued by
one service, **lk-jwt-service**, and it issues one only after asking the
homeserver a single question: *is this person joined to this Matrix room?* If
the answer is no, there is no token, and without a token the SFU does not
listen. Room membership is the whole access model. There is no separate list of
who may call, no password on the SFU, and nothing that can be shared out of
band.

Two consequences, both deliberate:

- **Leaving the room ends the ability to rejoin the call.** Not immediately for
  someone already connected — their token lasts an hour — but they cannot get
  another one.
- **If the service cannot reach the homeserver, nobody gets in.** It was broken
  on purpose to find out which way it fails: with membership look-ups turned
  off, every request is refused with `Unable to verify room membership`,
  including requests from people who really are in the room. It fails closed.
  That is the right way round, and it is checked rather than assumed — see
  below.

Who may *join* is one question. Who can *hear* the media on its way through is
another, and the next section answers it.

## End-to-end encryption

**A call in an encrypted conversation or channel is end-to-end encrypted. A
call in a channel that is not encrypted is not.** There is no switch for it:
the call carries the promise the channel already makes for its messages. In a
channel that is not encrypted the media is encrypted on the way to the media
server, as every WebRTC connection is, and the media server can see and hear
it. That holds even though the server is your own, and it is the sentence to
put in front of anybody deciding where to talk about something that matters.

### How it works

Each person in the call encrypts what they send with a key of their own. The
key never travels to the media server. matrix-js-sdk sends it to every device in
the call as an encrypted device message, the same way the keys to a room's
messages travel. LiveKit then encrypts each frame in the browser, before it
leaves, and the receiving browser opens it with the sender's key. The media
server forwards frames it cannot open.

- **Somebody who leaves loses the key.** The moment anybody leaves, everybody
  makes a new key and sends it to the people still there. The old one is
  retired a second later, so the person who left cannot open anything said
  after.
- **Somebody who joins gets a new key too, mostly.** A newcomer cannot open
  what was sent before they arrived, because the key changes when they join.
  The exception is a key less than ten seconds old, which is passed on instead,
  so that five people arriving together do not cause five changes. Somebody who
  recorded the encrypted stream before joining could therefore open at most the
  last ten seconds before they joined. Those are the SDK's defaults, and Trapez
  keeps them.
- **The encryption runs in a worker that ships with the client.** The page
  loads it from its own server; nothing comes from anywhere else, and the
  page's policy (`worker-src 'self' blob:`) would refuse it if it did. A call in
  a channel that is not encrypted never loads it.
- **There is nothing to configure on the server.** LiveKit forwards what it is
  given and needs no setting for this.

### What the call bar says

- **End-to-end encrypted**, with a lock, once everybody's media goes out
  encrypted. Each person's media says whether it is, on its way through the
  media server.
- **Not end-to-end encrypted for everybody**, when somebody in the call sends
  unencrypted media. Trapez never does that in an encrypted channel, but
  another Matrix client might. That person is marked *not encrypted* in the
  list of people, because the media server can hear and see them.
- **Nothing** in a channel that is not encrypted. The channel's header already
  says so.

A browser that cannot encrypt a call is not let into one. It gets a sentence
naming the browsers that can, and nobody is told it joined. Quietly joining
without the encryption would break the promise for everybody else in the call.

### What the media server still knows

The encryption covers what is said and shown, not the fact of the call. The
media server still knows who is in a call, from when to when, and how much each
person sends. It also knows *when* somebody speaks, because the browser marks
each sound packet with how loud it is, outside the encrypted part, and that is
how the call bar shows who is speaking. What they say, it does not hear.

### Joining a call that is already running

The newcomer hears and sees the others about a second or two after joining,
once the keys have arrived. Until then, frames that cannot be opened are
dropped, never played. In an encrypted channel the others also send their
membership again for a newcomer (see
[Joining late, in an encrypted room](#joining-late-in-an-encrypted-room)), and
the keys go to the people a device can see in the call, so the two fixes
depend on each other.

### How it is tested

The browser suite does what the operator of the media server could do: it lets
itself into an encrypted call with the server's own key, as a hidden
participant, and looks. The frames reach it, and the test checks that they do,
but it cannot turn them into a picture. The two people in the call see each
other's camera at the same moment. A second test runs the same check against a
call in a channel that is not encrypted and sees the picture, which shows that
the first one would notice if the encryption were missing. Both run in Chromium
on every pull request. Firefox and Safari are on the hand-checked list below.

## The three services

```
browser ──── WebSocket + media ────▶  LiveKit SFU          (port 7880, 7881, 7882/udp)
   │
   └──── "may I have a token?" ────▶  homeserver  ──────▶  lk-jwt-service
                                       (checks the room membership,
                                        then signs with the shared secret)
```

| | What it is |
|---|---|
| **LiveKit** | The media server. `rtc-config/livekit.yaml`. Creates no rooms of its own: `auto_create` is off, so a room exists only because a token was issued for it. |
| **lk-jwt-service** | Registered with the homeserver as an application service. Turns a room membership into a LiveKit token, and tells the homeserver when somebody's connection drops so that their call membership can be withdrawn. |
| **Synapse** | Tells clients where calls happen (`/rtc/transports`), answers the membership question, and forwards `/rtc/livekit/*` to the token service so that clients only ever talk to the server they already trust. |

### Getting through a firewall

**No coturn.** The original plan listed a separate TURN server for participants
behind restrictive firewalls. LiveKit has one built in, so the third service was
dropped — one fewer thing to run, configure and keep patched. It is not switched
on in development, where there is no firewall to get past.

That decision is worth stating properly, because "we left out the firewall
traversal server" sounds like a corner cut. What a TURN server does is stand in
the open internet and relay media for somebody whose network will not let them
talk to anything else. In Trapez the SFU already *is* that: it sits at a public
address, every participant connects to it rather than to each other, and there
is no peer-to-peer case left for a relay to rescue. The remaining question is
only which transport reaches it, and there are three answers, in the order
LiveKit tries them:

| | Reaches the SFU over | Covers |
|---|---|---|
| 1 | UDP, directly | almost everybody |
| 2 | TCP, directly | networks that drop UDP |
| 3 | TURN, LiveKit's own | networks that allow nothing but 443 outbound |

The third is the one coturn would have provided, and LiveKit has it built in —
it is off by default because it needs a certificate of its own to be worth
anything (TURN over TLS on 443 is what gets through a network that inspects
everything). If a test from a restrictive corporate network fails while the
same laptop works elsewhere, that is the switch to look at, and it is
LiveKit's `turn:` section rather than a new container.

**Open the UDP port before judging a call.** A stack with only the TCP port
open works, and a call over it sounds worse — more delay, worse behaviour when
the network is busy. Somebody testing quality on a machine whose UDP port was
never opened is measuring the fallback and will conclude the wrong thing.

## The strings that have to match

The SFU's URL is written down twice: as `LIVEKIT_URL` in `docker-compose.yml`
and as the transport `url` in `rtc-config/matrix-rtc.yaml`. lk-jwt-service
compares them character by character before it issues anything.

This is worth knowing because of how it fails. With a single trailing slash on
one of them, all three services start, all three log that they are fine, the
homeserver cheerfully tells clients where to call — and every token request
comes back `400 M_INVALID_PARAM`. Nothing points at the cause.

So the comparison is a check rather than a comment: `just rtc-config-check`
reads both files and refuses a mismatch, and CI runs it on every pull request.

## Checking that it works

```bash
just generate-rtc-config   # once: the shared secret and the service's tokens
just up
just smoke-rtc
```

`just smoke-rtc` walks the whole chain against the running stack and says what
it found:

- the homeserver advertises the stable MatrixRTC endpoints
- it names an SFU
- a member of a room is issued a token that lets them join, be heard and hear
- **somebody who is not in the room is refused, with `403 M_FORBIDDEN`**

The last line is the one that matters. A happy path that works proves the
plumbing; a stranger being turned away proves the access model. When the check
fails it names the likely cause, because the three ways this breaks all produce
errors that point somewhere else — it was broken three ways deliberately to
find out which message goes with which cause.

`just rtc-config-check` is the part that needs no running services, and is what
CI runs.

## Secrets in development

`just generate-rtc-config` writes two files, both gitignored:

| | |
|---|---|
| `rtc-config/keys.yaml` | The secret LiveKit and the token service share. One file, read by both, so there is no second copy to drift. |
| `rtc-config/lk-jwt-service-registration.yaml` | The application service registration, holding two tokens that are, between them, access to the homeserver on behalf of any local user. |

**The two files need different permissions, and getting that wrong stops one
service or the other.**

- `keys.yaml` is **0600**. LiveKit reads its own key file and refuses to start
  if anybody else can read it: `key file others permissions must be set to 0`.
  It runs as root in its container, so the narrow permission costs nothing.
- `lk-jwt-service-registration.yaml` is **0644**. Synapse runs as uid 991 while
  the file belongs to the developer, and there is no way to hand it over from
  the host without root. With 0600 Synapse does not start at all.

Both are secrets for a homeserver on `localhost` that `just wipe-db` throws
away. `just rtc-config-check` checks the modes, because this failed once in a
way that looked like something else entirely: the chmod was wrong from the
start, and the SFU kept running only because it had been started before the
file changed. The next restart, days later, was the first anybody heard of it.
Production does it differently, and that is written down where production is.

## Ports

| | |
|---|---|
| 7880 | The signalling WebSocket the browser connects to |
| 7881 | Media over TCP — the fallback where UDP is blocked |
| 7882/udp | Media. One port, not a range: a range means one Docker port proxy per port, and publishing a hundred of them makes starting the stack slow for no gain on a machine with one SFU |

In production the two media ports have to be reachable from the internet, and
the signalling WebSocket has to be behind TLS. The production stack does that:
Caddy serves `wss://` for the SFU on a name of its own, and the media ports are
published straight through. Which ports to open in a firewall, and why the
published port and the configured port have to be the same number, is in
[operations/installation.md](operations/installation.md#7-calls).

## In production

The production stack carries the same two services as development, arranged
differently in three ways. All three are forced by the move from one machine to
a machine other people reach.

**Three names, not one.** `TRAPEZ_DOMAIN` is the client, `TRAPEZ_MATRIX_DOMAIN`
is the homeserver, and `TRAPEZ_RTC_DOMAIN` is the SFU's signalling socket.
Caddy serves all three and gets a certificate for each. The browser opens
`wss://${TRAPEZ_RTC_DOMAIN}`, because a page served over https will not open a
`ws://` connection — and that URL is the one that has to match in three files,
which is what `scripts/check-rtc.py --static` is for.

**The token service has a name of its own.** In development it shares the SFU's
network namespace so that one `localhost` URL can be true both for the browser
and for the service. In production the SFU's address is a public name, true
everywhere, so the trick is unnecessary — and the homeserver reaches the token
service at `lk-jwt-service:8080` rather than at the SFU's name. That one
difference is why there are two registration files,
`rtc-config/lk-jwt-service-registration.yaml.example` for development and
`deploy/rtc/lk-jwt-service-registration.yaml.example` for production.

**The media ports are published one to one.** Not remapped — the same number
inside the container and outside it. LiveKit puts its port into the addresses
it offers the browser, so a port Docker translated on the way through would be
advertised as something nothing can reach: the call connects, the signalling
succeeds, and no sound arrives. There is no error anywhere to see. The static
check compares the published port with the configured one for that reason.

What a firewall has to allow:

| Port | From | For |
|---|---|---|
| 443/tcp | the internet | the client, the homeserver, and the SFU's signalling socket |
| 443/udp | the internet | the same over HTTP/3. Caddy offers it to every browser; closed, each one tries, waits and falls back to HTTP/2 |
| 80/tcp | the internet | the redirect to https, and Let's Encrypt's HTTP-01 check |
| 7882/udp | the internet | call media. **This is the one people forget** |
| 7881/tcp | the internet | call media where UDP is blocked |
| 8448/tcp | the internet | Matrix federation, if you federate |

[operations/installation.md](operations/installation.md#7-calls) is the
step-by-step version, including the two secrets to generate and the one
configuration file to copy.

## Testing between two machines

The browser suite proves that two people in two browser contexts on one machine
join one call and hear each other. It cannot prove that a call crosses a
network, because there is no network in it.

So the second check is by hand, and `just tunnel` is what makes it possible
without TLS. On the other machine:

```bash
just tunnel pdr@thinkpad     # or whatever the development machine is called
```

Trapez is then on `http://localhost:5173` over there — as `localhost`, which is
the point: a browser treats it as a secure context and hands over the
microphone. Four ports are forwarded: the frontend, the homeserver, the SFU's
signalling socket and its TCP media port.

Media goes over TCP, because `ssh -L` does not carry UDP. For that to work,
`node_ip: 127.0.0.1` has to be uncommented in `rtc-config/livekit.yaml` —
otherwise the SFU offers an address inside its container that nothing at the
far end of the tunnel can reach. The line is there with a note on it.

What a tunnel will not do is reach an iPhone or an iPad. A phone will not let
you edit a hosts file, and there is no `localhost` exception to be had: the
page has to be served from a real name with a real certificate, or the browser
withholds the microphone and `crypto.subtle` and the call fails in the silent
way described above.

So the second machine gets you Chrome against Firefox on a desk. The phones
need a deployment — the production stack, on a server, with certificates. Two
pieces of that are here: the stack carries the call services (above), and
[operations/dns-01-certificates.md](operations/dns-01-certificates.md) covers
the case where the proxy cannot get its own certificate, which is what a
wildcard or an instance that is not publicly reachable comes down to. Where we
run such an instance ourselves is not in this repository: it names hosts, keys
and customers, and none of that belongs in a public one.

## Browsers we have actually tried

Calls touch the parts of a browser where the differences are real:
`getUserMedia`, autoplay policy, device enumeration, WebRTC. So this is a
checklist somebody walks through, not a claim.

A dash means that nobody has written down a result, not that the browser was
never used. Trapez has been tested on our test instance with Chrome on Linux,
Chrome and Safari on a Mac, and Chrome on an iPhone, without going through this
table row by row. Firefox and Safari on iOS are still to come.

| Browser | Voice call | Camera | Blur | Screen | Device pickers | Encrypted call | Notes |
|---|---|---|---|---|---|---|---|
| Chrome / Chromium | — | — | — | — | — | — | |
| Firefox | — | — | — | — | — | — | |
| Safari (macOS) | — | — | — | — | — | — | Expected to need *Let the sound through* |
| Safari (iOS) | — | — | — | — | — | — | iOS Safari cannot share a screen at all. Needs a real certificate: a tunnel is not enough, and nor is a hosts file. See [Testing between two machines](#testing-between-two-machines) |

While walking a row, these are the things worth doing on purpose, because
none of them can go wrong in the automated suite:

1. **Make the window small**, and then large again, with two people on camera.
   A tile that goes black and stays black is adaptive streaming pausing a
   picture it thinks nobody is looking at.
2. **Walk into another channel** and back while on camera. The call bar is
   meant to stay, pictures and all.
3. **Pull the network out** for a few seconds. The bar should say
   *Reconnecting…* and then *Connected*, and the pictures should come back on
   their own.
4. **Open the screen picker and close it again** without choosing. Nothing
   should happen, and nothing should be said.
5. **Turn the blur on with the camera off, then the camera on**, and watch the
   other side: the first picture to arrive should already be blurred. Then
   look at how smooth the picture is with the blur on and off.
6. **Call in an encrypted conversation**, and check that the bar says *End-to-end
   encrypted* on both sides and that each hears and sees the other. Then have a
   third device sign in and join: within a couple of seconds it should hear
   and see everybody, and the bar should still say the same.

Four rows, and they are the four that matter. Anything more exotic —
another engine, an older release, a phone nobody here owns — is a report we
would be glad to have and not something we are going to pretend to test.
Open an issue with the browser, its version and what happened.

Longer term this splits in two: the tests that run on every pull request, and a
heavier set that runs when something is actually released. A call between two
machines, and an Android browser under QEMU, belong in the second. Nothing of
that exists yet.
