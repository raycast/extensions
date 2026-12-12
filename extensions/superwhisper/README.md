# superwhisper

Change modes, start and stop recordings, search history, copy or paste the most recent transcript, and open settings.
Choose AI Processed or Unprocessed transcript variants in command settings for history copy/paste commands.
Set a custom recording directory for Search History via command preferences.

## Meetings

Search Meetings lists your Superwhisper meetings with their summaries and private notes, and copies or pastes a summary or the full transcript. The Recent Meetings widget shows your latest meetings above Root Search, with a shortcut to open Superwhisper and start a new one. You can also ask Raycast AI about your meetings with `@superwhisper`.

Meetings are read with the [Superwhisper CLI](https://superwhisper.com/docs/get-started/cli). Superwhisper installs it when you connect an agent in Meeting settings, or you can install it yourself:

```bash
curl -fsSL https://superwhisper.com/install-cli.sh | bash
```

If you installed it somewhere other than `/usr/local/bin` or `~/.local/bin`, set its location in the extension's preferences.

Requires the installation of superwhisper. 
Go to [https://superwhisper.com](https://superwhisper.com) to download & use for free.
