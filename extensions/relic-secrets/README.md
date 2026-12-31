# Relic for Raycast

Search, copy, and save [Relic](https://withrelic.com) secrets from Raycast. The extension runs the Relic CLI on your Mac, which encrypts and decrypts every value.

## Setup

1. [Install the Relic CLI](https://docs.withrelic.com/introduction#installation).
2. Run `relic login`, then run `relic` once to enter your password.

The extension looks for `relic` in the Homebrew, install script, Bun, and npm locations. If yours is somewhere else, such as under nvm, set **Relic CLI Path** in the extension settings.

## Account and plans

The extension is free, and it needs a Relic account.

- **Free**: every command works, with one project of your own. Relic has this plan only for accounts created before 24 December 2026.
- **Pro and Team**: every command works. Pro includes five projects and sharing. In a Team organization, members can work on projects together.
- **No plan**: you can still search, copy, paste, and delete what you saved, but not add or change anything. You can also read projects that someone shared with you.

New accounts start with a 7-day trial of Pro or Team, which needs a card. See [pricing](https://withrelic.com/#pricing).

## Commands

| Command        | What it does                                                             |
| -------------- | ------------------------------------------------------------------------ |
| Search Secrets | Find a secret in an environment, then copy, paste, edit, or delete it    |
| Save Secret    | Add a secret to an environment                                           |
| Search Vault   | Find a personal vault item, see what expires soon, copy a reveal command |
| Add Vault Item | Save an API key, login, secret, or note                                  |

## Security

- New values go to the CLI over stdin, never in arguments.
- Copied values are marked as concealed, so Raycast leaves them out of Clipboard History.
- Paste Value pastes only if the same app is still in front after decryption. Otherwise it copies the value.
- Error messages never include output of the CLI.
- Project, environment, and folder names are cached on your Mac. Secret names, vault item names, and values are not.
- Vault values show only in your terminal, because `relic vault reveal` asks a person to confirm. The extension copies that command and does not run it.
