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

Debug builds of Bastion write to `Integration-dev` and use the `bastion-dev` scheme; the
extension reads that folder when the installed app's is missing.

## Development

```sh
cd Integrations/Raycast
npm install
npm run dev      # loads the extension into Raycast
npm run lint
```

## Publishing to the Raycast Store

Publishing is the maintainer's to do. It opens a pull request in Raycast's public
`raycast/extensions` repository, which Raycast's team reviews.

1. Set `author` in `package.json` to the maintainer's Raycast username.
2. Take screenshots with Raycast's **Capture Window** command, with **Save to Metadata**
   ticked: the Start Preset list, and the widget during a session and with none. They land
   in `metadata/`.
3. Add a `## [Title] - {PR_MERGE_DATE}` entry at the top of `CHANGELOG.md`.
4. `npm run build` and `npm run lint`, then try the built extension in Raycast.
5. `npm run publish`, which asks to sign in to GitHub and opens the pull request.

Every later update is published the same way, from this folder.
