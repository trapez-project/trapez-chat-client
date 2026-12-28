### Fixed

- **The client is compressed behind a proxy, too.** The image's web server
  compressed nothing for a request that came through a proxy announcing
  itself with a `Via` header, as Caddy does. Behind a proxy that does not
  compress for itself, the 2.7 MB of JavaScript and the 9 MB of WebAssembly
  for the background blur went out uncompressed. Now they go out at 0.8 MB
  and 2.9 MB. The stack's own Caddy compressed them anyway, so an
  installation that follows the guide only notices the change as gzip in
  place of zstd.
