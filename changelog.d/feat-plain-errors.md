### Fixed

- **Errors are said in plain words.** What the Matrix SDK throws reached the screen as it
  stood: `MatrixError: [403] Invalid username or password. (https://matrix.example.org/_matrix/client/v3/login)`,
  status, class name and API address included. It is now one sentence about what the
  person was doing: "The username or password is wrong.", "This server does not take new
  accounts. Ask its administrator for one.", "You are not allowed to invite people to this
  channel." A server that cannot be reached is named ("Trapez could not reach
  matrix.example.org. Check the address and your connection, then try again."), a failing
  server is called that, and rate limiting says how long to wait. This covers signing in,
  registering, inviting, joining, creating a channel, starting and extending
  conversations, saving the profile and searching.
- **A channel that could not be joined says so.** The *Join* button used to turn back
  into *Join* as if nothing had happened. The reason now appears on the channel's row.
