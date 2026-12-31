### Fixed

- **What you write just before signing out stays readable for you.** Signing out
  deletes this device's keys, and matrix-js-sdk had not always uploaded the newest
  ones to the key backup by then: on the test instance a message and a scheduled
  message became unreadable for their own sender. *Log out* now brings the backup
  up to date first and signs out by itself when it is. On a device that saves no
  keys — never unlocked, or no recovery on the account — it says what would be lost
  and asks.
