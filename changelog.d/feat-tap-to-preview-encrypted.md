### Added

- Link previews in an encrypted room, on request. Under a link there is a button, *Show a preview of example.org*, with a line saying that the server fetches it and sees the link to do so; the homeserver is asked only when somebody presses it, about that one link. A preview already fetched in this session is shown at once, because showing it asks nobody. With previews switched off in `config.json` there is no button.

### Documentation

- `doc/encryption.md` no longer lists the history question when inviting as unbuilt; it shipped earlier.
