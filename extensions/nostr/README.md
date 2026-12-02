# Nostr

Publish notes to [Nostr](https://github.com/nostr-protocol/nostr) and view trending Nostr notes, right from Raycast.

Nostr is a decentralized social protocol. There's no central account: your identity is a keypair, and notes are
signed events sent to public relays.

## Features

- **Publish Note** — write and publish a note (kind 1) to the relays you choose, signed with your key. Includes
  optional `client` metadata. Nothing is posted without you pressing submit.
- **View Trending Notes** — read-only feed of trending notes. **No secret key required.** Shows author name +
  avatar, note text, inline **images**, **video** links (opened in browser; Raycast can't embed video), NIP-10
  **replies**, NIP-18 **quoted** notes, and `nostr:npub…` / `nostr:nprofile…` mentions resolved to names.
  Toggle a "Show Details" panel; open in browser (njump.me); copy id / npub / link / text.

## Setup

**View Trending Notes needs nothing.** No key, no account, no relay configuration. It reads only public data.

**Publish Note** needs your private key:

1. **Private Key (nsec or hex)** — your Nostr secret key, `nsec…` or 64-char hex. Used only to sign notes you publish;
   stored in Raycast's preference storage. Never used for reading, and never required for **View Trending Notes**.
   Generate one with any Nostr client; keep it secret.
2. **Relay URLs** _(optional)_ — comma-separated relays for publishing. Sensible defaults are set
   (`wss://relay.damus.io`, `wss://nos.lol`, `wss://relay.primal.net`, `wss://nostr.mom`); no input needed.
   **View Trending Notes** uses its own hardcoded read + profile relays and ignores this.

## Privacy & terms

- Publishing sends your signed note to the relays you choose; anyone can read public Nostr relays. Read-only
  **View Trending Notes** fetches public events + profiles; no identity is sent.
- Data sources are third-party services. **Nostr is permissionless**; events on public relays can contain anything.
- Trending: [nostr.wine](https://docs.nostr.wine/api/trending) (no key, rate-limited ~1 req/s) +
  public read relays; profile names from public kind-0 events (purplepag.es and others). Check their terms.
- Trending notes from accounts with no profile (kind-0) on the profile relays are hidden; in practice these are
  bots gaming the trending list.
- Relays can be slow or unavailable; names/media are best-effort and degrade gracefully.

## Develop

```bash
npm install
npm run dev        # ray develop → run in Raycast
npm test           # node --test
npm run lint       # ray lint
npm run build      # ray build (distribution) — run before submitting
```

## License

MIT. © saadel.
