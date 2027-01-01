### Fixed

- **The configuration templates are complete.** The installation guide's
  `config.json` left out read receipts, presence, reading aloud, the language
  and two of the preview settings, so an administrator who copied it never saw
  them. It now lists every setting at its default. `.env.example` gains
  `TRAPEZ_REVISION` and shows the default of each switch that is commented out.
  A check keeps both complete.
