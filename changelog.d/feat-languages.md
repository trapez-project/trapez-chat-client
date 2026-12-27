### Added

- **Trapez starts to speak German.** The sign-in screen, the error messages and the
  Display panel are translated; the rest of the client follows area by area and is
  English until then. German says "Sie"; whoever would rather be addressed with "du"
  chooses *Deutsch (Du)*. The language follows the browser unless somebody chooses one, in
  the Display panel or on the sign-in screen. The choice is kept in the account, so
  every device follows it, as a plain language code. An administrator can set the
  default for everybody who has not chosen (`language.default` in `config.json`).
- **The sign-in screen no longer calls Trapez "GDPR compliant".** Compliance is
  something an operator achieves, not a property of the software; it now says
  "Built for GDPR".
- **The page says which language it is in** (`<html lang>`), so screen readers pick
  a voice that can say the words.
