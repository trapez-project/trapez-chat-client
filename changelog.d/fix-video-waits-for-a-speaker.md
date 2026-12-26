### Fixed

- **The far side's camera stayed black until somebody spoke.** A video track
  was subscribed and then never put on its tile: the handler for a newly
  subscribed track returned early for anything that was not sound, so a
  picture waited for some unrelated redraw — in practice a change of active
  speaker. On a real call between a laptop and a phone the tile stayed black
  for over two minutes and the picture appeared the instant somebody spoke into
  the phone. Reproduced locally with a microphone that records silence: about
  300 KB of video arrived at the receiving browser in twenty seconds while the
  tile stayed black. Now drawn the moment it arrives.

  The browser suite could not see it: Chrome's fake microphone beeps without
  pause, so in every call test somebody was always speaking. One call test now
  runs on a silent microphone, and the class that wraps LiveKit has tests of its
  own for the first time.
