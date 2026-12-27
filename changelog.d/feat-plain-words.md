### Changed

- **Matrix's words are gone from the interface.** The sign-in screen asks for the
  *Server* rather than the *Homeserver*, and takes `chat.example.com` as it is
  written: the field used to turn away an address without `https://` in front. People
  are shown by their display name; where two need telling apart, by the name they sign
  in with, with the server added only for somebody on another one ("bob on
  partner.example") instead of `@bob:partner.example`. That covers the people an `@`
  could mean, invitations from other servers, and names in a call or the typing line.
  The switch for creating a channel says *Open to other servers* instead of *Federated*,
  encryption is described for conversations rather than rooms, and muting no longer
  mentions push rules.
- **The profile tells two names apart.** It showed the full id under *Login name*,
  which is not what anybody types to sign in. It now says which name you sign in with
  and which address somebody on another server invites you by.
- **An encrypted conversation no longer claims late joiners see nothing earlier.**
  Since invitations can pass the past on, the badge says that whoever invites them
  decides.

### Fixed

- The logo on the sign-in screen showed an S, left over from an earlier name. It
  shows a T.
