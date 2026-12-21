### Changed

- **Two modules split in two**, so that editing them during development no
  longer reloads the whole page. A module that exports anything other than
  components cannot be hot-reloaded with its state intact: Vite has no way to
  know who else holds the exported value. The context the client hands down
  now lives in `context/matrixContextValue.ts`, and the function that scrolls
  to a message in `utils/jumpToMessage.ts`.

  Nothing changes in the built client. What changes is that editing the
  provider or a message bubble no longer costs you the conversation you were
  looking at. `MatrixContext.tsx` also drops from 336 lines to 171, which is
  the size [ROADMAP.md](ROADMAP.md) asked of it in M0.
