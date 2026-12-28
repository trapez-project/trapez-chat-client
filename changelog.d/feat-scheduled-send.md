### Added

- **Send later.** The clock beside *Send* hands a message to the homeserver, which
  sends it at the time you choose even if none of your devices is online then:
  tomorrow morning, Monday morning, or any time up to a week ahead. Every time is
  shown with its time zone. Messages waiting to go are listed above the message
  box, to send now, edit or delete. In an encrypted conversation the message is
  encrypted when it is scheduled, for the people there at that moment, and the
  browser keeps its text until it is sent, because the server holds only
  ciphertext. Signing out deletes that copy.

### Changed

- **`max_event_delay_duration` is now `7d` instead of `24h`** in
  `deploy/rtc/matrix-rtc.yaml.example`, because "Send later" uses the same setting.
  **An existing installation keeps its own `data/synapse/matrix-rtc.yaml`.** To
  allow a week, change the line there and restart Synapse
  (`docker compose -f docker-compose.prod.yml restart matrix-backend`). Left at
  `24h`, a later time is refused and Trapez says the limit is 1 day.
