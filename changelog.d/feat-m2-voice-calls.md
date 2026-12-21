### Added

- **Voice calls.** A channel's header has a call button, and it says what
  pressing it will do: *Start call*, *Join call · 2*, or *Leave call*. There is
  no ringing — a call is a place in the channel that people walk into. While
  you are in one, a bar across the top of the window carries the channel's
  name, who is in the call, a microphone picker when the machine has more than
  one, mute, and leave. It stays there when you walk into another channel, and
  the channel's name turns into a button that takes you back.

  Each person in the bar is listed as speaking, muted or listening, and a
  screen reader is told the same thing rather than being left with a coloured
  dot. When a browser refuses to play sound nobody asked for — Safari does —
  the bar offers *Let the sound through* instead of leaving the call silent.
  When something goes wrong it says so in a sentence, with no error codes and
  no mention of LiveKit.

  Still not built, and still [M2](ROADMAP.md#m2--calls): video, screen sharing,
  and ringing.

- **`just tunnel <host>`** forwards the development stack to a second machine,
  so its browser sees Trapez as `localhost` and will hand over the microphone.
  This is what makes a two-machine test possible without certificates.
  [doc/calls.md](doc/calls.md) has the rest, including why the media goes over
  TCP and what an iPhone would need instead.

### Changed

- **Starting the first call in a channel lowers one permission in it.** Saying
  "I am in this call" is a Matrix state event, and a channel demands moderator
  level for those by default — so everybody who was invited rather than
  inviting was refused, silently: they appeared to join, heard nothing, and
  nobody saw them. The first person to start a call now allows that one event
  for ordinary members, under both names it goes by, and changes nothing else.
  It happens once per channel and needs somebody who may change its settings;
  anybody else is told to ask them. A channel that already allows calls at some
  level is left exactly as it is.

- **The client refuses to start a call on a page the browser does not consider
  secure**, and says that the page has to be `https` or `localhost`. Elsewhere
  a browser withholds `crypto.subtle` as well as the microphone, and without it
  every call membership fails to parse: two people would sit in the same call,
  each seeing an empty room. Failing with an explanation is better than that.

### Fixed

- **`just generate-rtc-config` wrote the media server's key file world-readable
  (0644).** LiveKit refuses to start on that — `key file others permissions
  must be set to 0` — so a fresh checkout could not run calls at all. The
  running one survived only because it had started before the file was
  changed, which is why this took days to surface. The file is now 0600, and
  `just rtc-config-check` checks the mode, so the next one is caught at once.
