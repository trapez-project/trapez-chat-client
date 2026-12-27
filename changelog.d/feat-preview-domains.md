### Added

- **Link previews in encrypted rooms for listed domains.** Under a link in an encrypted
  room there is a second button, *Always show previews from example.org*: from then on,
  links to that domain and anything under it preview without the question, on every
  device of the account. The Privacy panel lists these domains, adds one by hand and
  takes one off again. The list is kept in the account, where whoever runs the server can
  read it; the panel says so.
- **Operators can list their own domains.** `urlPreview.encryptedRoomDomains` in
  `config.json` lets links to a company's intranet, ticket tracker or code forge preview
  in every encrypted room without asking. The Privacy panel shows this list to everybody,
  under *Set by your administrator*.
