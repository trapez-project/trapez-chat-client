### Added

- **Blur the background in a video call.** *Blur background* in the call bar
  blurs everything behind you, on your own device. Turn it on before the camera
  and the camera is only sent once the blur is on its picture; if the blur
  cannot start, the camera stays off and the bar says why. The choice is kept
  on this device. Shown where the browser can do it: current Chrome, Edge and
  Firefox, and Safari from 16.4, with a graphics card. On a virtual desktop or
  a VM without one the blur froze the page, so there it is not offered. Where
  such a machine is not recognised by name, the blur notices it is too slow:
  the camera goes off rather than on unblurred, the bar says why, and this
  device offers the blur again only when asked to try again.
- **A `NOTICE` file** naming what Trapez ships that is not its own code: for
  now MediaPipe's WebAssembly and Google's selfie segmentation model, both
  Apache 2.0.

### Changed

- **The client image is about 10 MB larger**: MediaPipe's WebAssembly,
  served from `/mediapipe/tasks-vision-<version>/` with long caching and
  gzip. It is fetched only by a device that blurs, about 3 MB compressed,
  once. Nothing for the blur is loaded from jsDelivr or from Google, which is
  where the library looks by default.
