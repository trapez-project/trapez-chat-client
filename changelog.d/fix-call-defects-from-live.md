### Fixed

- **Calls asked for no microphone and no camera, and blamed the hardware for
  it.** The production image sent `Permissions-Policy: camera=(), microphone=()`
  — an empty allowlist, which forbids the feature for every origin including
  the page itself. A browser then refuses outright and deliberately shows no
  permission prompt, so a real deployment joined calls muted and blind while
  reporting "No microphone was available". Screen sharing worked throughout,
  because `display-capture` was not on the list, which made it look like a
  device fault rather than a policy one. Browsers disagreed about the rest of
  it — the media server's log shows every microphone track published muted and
  never unmuted on both clients, while an iPhone's camera came through anyway —
  which is a good reason not to trust one browser's behaviour as the test. The header now allows the three things
  a call needs, and `just prod-check` fails the build if one is taken away
  again. The browser suite could not have caught this: it runs against the
  development server, which sends no such header.

- **Ringing was silent and invisible outside the window.** The panel appeared;
  nothing else did. A call now also makes a sound — two alternating tones,
  generated in the browser rather than played from a file, so nothing is
  fetched and nothing is added to the image — and raises a notification from
  the system, so it reaches somebody whose window is behind others. Neither is
  guaranteed by a browser, so neither is allowed to be the only signal: an
  iPhone, where a page gets no notifications at all, rings by sound and panel.
  A muted channel rings silently but still shows the call, because muting says
  "stop interrupting me", not "hide calls from me".
