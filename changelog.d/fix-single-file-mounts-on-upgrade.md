### Fixed

- **An upgrade could leave the proxy and the media server running the previous
  release's configuration**, with every command reporting success. Two files in
  the production stack are mounted one at a time rather than as part of a
  directory, Docker binds a single file by inode, and `git checkout` writes a
  new file rather than editing the old one — so the containers went on reading
  the files you replaced. `docker compose up -d` does not fix it, which is what
  catches people out: it recreates a container when the *service definition*
  changes, and a bind-mounted file's contents are not part of that. The upgrade
  procedure now restarts both services, the reason is written out beside it with
  the measured behaviour of each command, and the troubleshooting table names
  the symptom.

- The troubleshooting table also names the other way a call goes silent: a proxy
  in front of Trapez sending its own `Permissions-Policy`. The image allows
  camera, microphone and screen; anything in front can take them away again, and
  a browser that has been told no shows no prompt at all.
