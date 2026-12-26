### Fixed

- **A call could ring in silence on an iPhone.** The ring made a fresh audio
  context when the call arrived and closed it when the ringing stopped. Chrome
  allows that once somebody has clicked anything on the page. Safari, and so
  every browser on an iPhone, lets sound out only while somebody is touching
  the page, and nobody is touching it when a call comes in. The page now keeps
  one audio context, wakes it on every tap, and rings through it, so a phone
  that has been touched since Trapez was opened rings aloud. A ring switch set
  to silent still means silent. The documentation no longer claims that an
  iPhone rings by sound regardless; it says what a phone needs, and that a
  locked one rings nothing, because that would take a push gateway.
