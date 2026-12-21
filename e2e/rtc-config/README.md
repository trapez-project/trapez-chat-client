# Call configuration for the browser tests

Everything in this directory belongs to the throwaway stack that
`just test-e2e` builds and destroys. **The keys and tokens here are committed
on purpose, and they are not secrets.**

There is deliberately no `keys.yaml`: LiveKit refuses to start if a key file
can be read by anyone but its owner, and git does not carry file permissions,
so a fresh clone would get an SFU that will not start. The test key is written
into `livekit.yaml` and handed to the token service as an environment
variable instead.

They are fixed test values because the test stack has to start the same way
every time, on a laptop and in CI, without a generation step that could differ
between the two. The homeserver they belong to lives for the length of one
test run, listens on a container network that nothing else can reach, and is
deleted afterwards along with its database.

The development stack does *not* work this way: `just generate-rtc-config`
creates its secrets freshly and `.gitignore` keeps them out of the repository.
The production stack does not either; see [../../doc/calls.md](../../doc/calls.md).

If you find yourself copying a value from here into anything that outlives a
test run, stop.
