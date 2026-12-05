<p align="center">
  <img src="https://raw.githubusercontent.com/lumantir/claude-plugin/main/lumantir/.claude-plugin/icon.png" width="88" alt="Lumantir">
</p>

<h1 align="center">L U M A N T I R</h1>
<p align="center"><b>The whole world, live, one keystroke away.</b><br><sub>We compute the future.</sub></p>

<p align="center">
  <a href="https://lumantir.com/en/agente/"><img alt="Get your key" src="https://img.shields.io/badge/get%20your%20key-lumantir.com-F0A019?style=flat-square&labelColor=0F0E0D"></a>
  <img alt="Raycast" src="https://img.shields.io/badge/raycast-extension-FAFAF9?style=flat-square&labelColor=0F0E0D">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-85827C?style=flat-square&labelColor=0F0E0D">
</p>

```text
╭─ Lumantir · the world now ───────────────────────────────┬─────────────────────────────╮
│  ◉ L U M A N T I R · the world now                       │  Risk      [ 3/5 elevated ] │
│                                                          │  world     7/10 high        │
│  🟠🟠🟠⚫⚫  Risk 3/5 elevated                              │  Red Sea   6/10 above normal│
│                                                          │  Europe    3/10 normal      │
│  Shipping slows near two straits                         │  3 months  more war (58%)   │
│  Risk 3 of 5: elevated. Shipping slows near two          │  ─────────────────────────  │
│  straits. Slightly more war in 3 months (58%).           │  Status    [ ● live ]       │
│                                                          │                             │
│  WHAT TO WATCH                                           │                             │
│  • Red Sea crossings                                     │                             │
│  • Oil above its 3-month range                           │                             │
│                                                          │                             │
│  THE ORACLE SAYS                                         │                             │
│  • Will oil close the month above 80? — 59% no           │                             │
│                                                          │                             │
│  🟢 live · updated 2026-12-05T09:00:00Z · lumantir.com    │                             │
╰──────────────────────────────────────────────────────────┴─────────────────────────────╯
```

<sub>Example screen from sample data. Your numbers are live.</sub>

## Install

1. Install **Lumantir** from the Raycast Store.
2. Copy your `lum_...` key from **[lumantir.com/en/agente](https://lumantir.com/en/agente/)**.
3. Open any Lumantir command; Raycast asks for the key once and keeps it in its encrypted preferences.

## Commands

| Command | What you get |
|---|---|
| **World Now** | The world right now: risk from 1 to 5, the day's headline, live levels, what to watch and the Oracle's next calls. |
| **Watch a Region** `region` | A region in one screen: tension, conflict, sky, sea and the last 24 hours. Try `hormuz`, `black sea`, `taiwan`, `red sea`, `baltic`, `europe`. |
| **Ask the World** `question` | Ask in plain words. `what if Hormuz closes for 14 days` runs a what-if, `should I worry about oil` checks forecasts, markets and conflict, a region name like `red sea` watches it. Anything else is treated as a topic to worry about. |

Every screen has **Refresh** (⌘R), **Copy as Markdown**, **Open Lumantir** and **Get a Key**.

Some sections (sky, sea, tension) come with the Agents plan. On other plans they show a 🔒 line and the rest of the answer still works.

## How it works

Every call goes to `https://lumantir.com/mcp` over HTTPS with your key. Nothing else is collected. Usage counts against your plan's daily requests (the entry plan allows 50 a day and 5 a minute), so identical answers are reused for 10 minutes; **Refresh** asks again.

## Development

```bash
npm install
npm run dev         # opens the extension in Raycast
npm run typecheck   # tsc on everything
npm test            # compiles the client and the markdown helpers, then runs node:test
npm run lint
```

The tests run against a local fake server; no key needed. `src/lumantir.ts` is a small single-file client with no dependencies; `src/format.ts` turns answers into markdown and routes questions, tested without Raycast.

Publishing to the Raycast Store goes through a pull request to `raycast/extensions`, opened with `npm run publish`.

## License

MIT for this code. The answers belong to Lumantir and follow the [terms of use](https://lumantir.com/en/agente/#termos): personal or internal use, no resale, no model training.

---

<p align="center">
<a href="https://lumantir.com">lumantir.com</a> · <a href="https://x.com/Lumantir">X</a> · <a href="https://www.instagram.com/lumantirtech">Instagram</a> · <a href="https://www.youtube.com/@lumantir">YouTube</a>
</p>
