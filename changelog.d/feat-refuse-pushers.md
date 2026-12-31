### Security

- **No notification goes to a third party's push gateway, whichever app asks.** The
  production proxy refuses when an app tries to register for push
  (`pushers/set`). The Trapez client never does, but another Matrix app on a phone
  would, and its gateway passes each push on to Apple or Google. `TRAPEZ_PUSH=on`
  allows it for an operator who wants that. Pushers registered before stay until
  their device signs out.
