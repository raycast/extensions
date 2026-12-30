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

**Note:** Raycast doesn't run inside your terminal, so sesh can't tell which multiplexer you use. If you use anything other than tmux, set it in `sesh.toml`:

```toml
multiplexer = "rex" # or "herdr", "herdr-app"
```
