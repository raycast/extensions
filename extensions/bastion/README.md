# Bastion for Raycast

A Root Search widget that shows the running Bastion session (or today's limits when none
runs), and a command that starts one of your session presets.

## Requirements

[Bastion](https://github.com/Vractos/Bastion), a website blocker for macOS 27, installed
and running, with **Settings › Integrations › Raycast** turned on. Save a session preset in
Bastion (the preset menu on its Now screen) to start it from Raycast.

## How it talks to Bastion

The extension never talks to the daemon. Bastion's app writes two files for it, but only
while **Settings › Integrations › Raycast** is on:

- `~/Library/Application Support/Bastion/Integration/status.json`: the session, the presets
  and today's limits. It holds the names you gave presets and limits, never the sites they
  block, and nothing about emergency passes.
- `…/Integration/token`: a random token. The folder is readable only by you (0700, files
  0600).

Start Preset opens `bastion://start?preset=<id>&token=<token>`. Bastion starts the preset
only with the right token, and only as you saved it. A Locked preset opens Bastion's Now
screen so you start it there. Turning the integration off deletes the folder and the token.
