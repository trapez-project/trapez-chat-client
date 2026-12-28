### Fixed

- A message you had just sent kept the id the browser made up for it until
  something else happened in the room, though the server had long since given it
  its own. Whatever was done to it from the screen in that time pointed at an id
  the server had never heard of: a vote on a poll you had just started was never
  counted. The screen now takes the server's id as soon as it is given, and a
  poll cannot be voted on or ended until the server has it.
- `/call` typed a second time right after the call connected could join it again:
  the call is now counted as yours as soon as this device is in it, not only once
  the server has handed back your membership.
