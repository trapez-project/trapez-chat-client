### Fixed

- **A call that rang in silence looked exactly like one that could not ring.**
  When the browser holds the ring's sound back until the page is touched, the
  call bar now says *Ringing silently: tap anywhere to hear it*, and the first
  tap starts the ring at once. On a test call the iPhone had put the idle page
  to sleep and woken it seconds before the call arrived, with no tap in
  between: the code was fine, and nothing on the screen said so. The ringer
  also no longer queues tones while the sound is held back. They used to all
  go off together on the next tap. And it tries to wake the sound when the
  page comes back into view.
