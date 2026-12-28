### Changed

- **The end-to-end tests for editing, deleting and replying wait for the server
  before they reload.** They waited for the screen, which shows the change at once
  as a local echo; on a busy run the reload now and then came before Synapse had
  the event, and the test failed for a change that never reached the server.
  Nothing changes in the client.
