### Security

- **Synapse's admin API is no longer reachable from the internet** in the
  production stack. The proxy answers `404` for `/_synapse/admin`, so the API
  is reachable only from inside the stack, as Synapse recommends. Before
  this, the only thing between the internet and an API that can deactivate
  accounts and read unencrypted rooms was an administrator's access token.
  Administrators reach it with `docker compose exec matrix-backend curl …`
  or over an SSH tunnel; the installation guide shows both. Takes effect
  once the proxy is restarted after the upgrade, as the guide's upgrade
  steps already do.
