### Added

- **Messages can be read aloud.** Every message has a *Read this message aloud* button in
  its row of controls. The *Read aloud* panel in the channel header has a switch that
  reads new messages in the open channel as they arrive (not your own), along with voice,
  speed, pitch and a *Try it* button. A *Stop reading* button appears beside the panel
  whenever anything is being read. What is read is the sender and then the message, made
  fit to hear: markdown markers dropped, links named by their site, code blocks announced
  instead of read out, files by kind and name. While new messages are being read, the
  screen-reader status line stays quiet, so the two are never heard together.
- **The browser speaks, and only with a voice installed on the device.** Chrome's
  *Google* voices and Edge's *Online* voices send the text to their maker to be spoken.
  Trapez never offers or uses them, and a device without a local voice does not get the
  function. The settings are kept in the browser, because voices differ per device.
- **`readAloud.enabled` in `config.json`** turns the function off for an installation.
  It is on by default, and only a real `false` turns it off.
