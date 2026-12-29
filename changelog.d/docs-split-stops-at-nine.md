### Changed

- **The split into a shared library stops at nine modules for now.** The
  message timeline and sending messages stay in the client until work on the
  archivar starts, because both still depend on parts only the client has.
  Nothing changes for anybody using Trapez. The roadmap now marks the split as
  done and makes the move the archivar's first step.
