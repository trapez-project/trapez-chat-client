### Changed

- **A message can be scheduled up to 31 days ahead instead of a week**, on a server that
  allows it: `max_event_delay_duration` is now `31d` in
  `deploy/rtc/matrix-rtc.yaml.example`. **An existing installation keeps its own
  `data/synapse/matrix-rtc.yaml`.** Change the line there and restart Synapse
  (`docker compose -f docker-compose.prod.yml restart matrix-backend`).
