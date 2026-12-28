SMB Finder searches an index kept by a small **smb-finder server**: a Docker Compose setup on your
NAS, a home server, or this Mac, with your folders mounted read-only. Setup takes about ten
minutes: **[find.ahtang.com](https://find.ahtang.com)**.

- **API URL**: the server's address and port, e.g. `http://nas.local:8787`
- **API Token**: printed in the server's log on first start: `docker logs smb-finder`

An `http://` API URL sends the token unencrypted over your network. That's usual on a home
network you trust; elsewhere, put the server behind HTTPS (e.g. a reverse proxy) and use `https://`.

To play files, connect to each share once in Finder (⌘K) and let macOS remember the password.
