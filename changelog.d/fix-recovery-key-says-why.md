### Fixed

- A recovery key that did not unlock the device was always reported as mistyped, even when it was right. Trapez now tells four causes apart: not a recovery key (a typo), a real key that belongs to another account or to recovery set up before, no recovery on the server, or a right key whose contents could not be fetched. A wrong key is caught before anything changes on the account.
