# Sesh

## Description

This is a extension for raycast to manage terminal sessions.

## Features

- Switch to sessions in tmux, Rex, herdr, or the Herdr app
- Create new sessions from zoxide results
- Open your terminal emulator

## How to use

1. Install [Raycast](https://raycast.com/)
2. Install [Sesh](https://github.com/joshmedeski/sesh)
3. Install [Extension](https://www.raycast.com/raycast)
4. Open Raycast and type "Connect to Session `sesh`" to connect to a session
5. First time you need to setup your terminal emulator to attach to sessions automatically

### Windows

The extension runs the Windows build of sesh (`sesh.exe`) from your Windows `PATH`, which suits Rex: set `multiplexer = "rex"` (see the note below). To see sessions on WSL or other machines, set `all_hosts = true` under `[rex]` in `sesh.toml` and add those machines to `rex hosts`. Their sessions show up as `<session>@<host>`. New sessions from zoxide or your config are created on Windows, and startup commands need `sh`, which Windows doesn't have.

Set Open With to the Rex app.

**Note:** Raycast doesn't run inside your terminal, so sesh can't tell which multiplexer you use. If you use anything other than tmux, set it at the top of `sesh.toml`, before any `[section]`. Without it, sesh tries tmux and fails with `exec: "tmux": executable file not found`:

```toml
multiplexer = "rex" # or "herdr", "herdr-app"
```
