### Fixed

- The installation guide's fault table explains why another Matrix app on the
  same server can lose its connection now and then over HTTP/3: a sync held
  open for 30 seconds races HTTP/3's own 30-second idle timeout. Trapez asks
  for 20 seconds and is not affected.
