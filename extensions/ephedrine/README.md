# Ephedrine

Control [Ephedrine](https://github.com/3xyy/ephedrine) from Raycast. Ephedrine is a free, open-source menu bar app that keeps your Mac awake while Claude Code, Codex, OpenCode and other coding agents work, and lets it sleep once they're done and you've walked away. It can keep them going with the lid shut too.

## You need Ephedrine

This extension only talks to the app. Install it with Homebrew:

```sh
brew install 3xyy/tap/ephedrine && ephedrine setup
```

It needs Ephedrine 1.3.5 or later. If it isn't installed or is too old, the extension says so and gives you the command to copy.

## Commands

- **Ephedrine Status**: what Ephedrine is doing (the same line as its menu), the Stay Awake timer, which agents are working and which one is waiting for you, the actions that make sense right now, and your Claude and Codex usage limits: how much is used, how far into the 5 hours or 7 days you are, and when you'd run out at this pace.
- **Stay Awake**: keep the Mac awake for 30 minutes to 8 hours, or until you turn it off.
- **Stay Awake for…**: pick a duration or type one, like `45m`, `1h30` or `2d` (up to 30 days).
- **Turn off Stay Awake**
- **I'm Leaving**: pause other apps and turn the screen off while agents finish, then the Mac sleeps. Any key or mouse movement brings everything back.
- **Toggle Keep Awake for Agents**: Ephedrine's main switch.

The extension opens `ephedrine://` links and reads `~/.claude/ephedrine/status.json`, both provided by the app. It doesn't need any permissions of its own.
