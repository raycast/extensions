# Grok Usage

A Raycast extension that shows how much of your Grok usage limit you've used.

![Grok Usage command in Raycast](media/grok-usage3.png)

## What it shows

- Weekly credit usage, overall and for each Grok product (such as Grok Imagine, App Builder, Chat, Build, and Voice)
- When your credits reset
- Grok Build token usage for today and the last 7 days
- Your recent Grok Build sessions

It has two commands and a widget:

- **Grok Usage**: a list view with everything above
- **Grok Usage Menu Bar**: your weekly usage percentage in the menu bar, refreshed every 5 minutes
- **Grok Credits** (widget): your weekly usage at the top of Raycast's Root Search. To add it, run **Manage Widgets** in Raycast and pick **Grok Credits**

![Grok Credits widget in Root Search](media/grok-usage-widget.png)

![Grok Usage in the menu bar](media/grok-usage-menu-bar2.png)

## Requirements

- [Raycast](https://www.raycast.com) 2.18 or later
- The Grok CLI, signed in with `grok login`

## How it works

- It reads your existing Grok CLI login from `~/.grok/auth.json`. It never changes that file.
- It gets your credit usage from the same endpoint the Grok CLI uses. SpaceXSI (formerly xAI) doesn't document this endpoint, so it may stop working without notice.
- When your login expires, it runs `grok models` so the CLI can renew it.
- Grok Build stats come from the session files the CLI saves in `~/.grok/sessions`.
- Costs show what the tokens would cost on the Grok API. Your subscription doesn't charge them.

## Disclaimer

This is an unofficial, personal project. It isn't affiliated with, endorsed by, or sponsored by SpaceXSI (formerly xAI). Grok is a trademark of SpaceXSI, and the name is used here only to say which service this extension works with.

The extension checks your usage automatically through an undocumented endpoint. You're responsible for making sure your use follows [SpaceXSI's terms](https://spacexsi.com/legal/terms-of-service).

## License

MIT
