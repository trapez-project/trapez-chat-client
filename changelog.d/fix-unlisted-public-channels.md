### Fixed

- **A public channel could be invisible to everybody but its own members, and
  nobody was told.** Browse Channels shows the homeserver's room directory, and
  Synapse lets nobody list a channel unless `room_list_publication_rules`
  allows it. With no rule at all it allows nothing, and our installation guide
  never mentioned the setting. Synapse then creates the public room anyway
  without listing it, and the client's request to list it was refused in a
  way only the browser console saw. Its creator still found the channel,
  because the list also shows channels you are in; on the test instance,
  somebody on a phone looked for it and could not find it. Now:
  - creating a public channel that the server will not list says so, instead
    of closing the dialog as if everybody could find it;
  - Browse Channels marks a public channel you are in as *not listed* when the
    directory does not have it, and offers **List** to whoever may list it.
    That covers channels made before the server allowed listing, which a
    change of configuration does not list by itself;
  - trying to create a channel whose address is taken by one you cannot see
    explains that, instead of passing on "Room alias already taken".

  The installation guide now sets `room_list_publication_rules: allow`.
  `doc/admin-configuration.md` explains what "public" means in Trapez:
  findable by everybody on this server. Keeping rooms off other servers is a
  job for the federation settings, and a `deny` here is not hardening.
