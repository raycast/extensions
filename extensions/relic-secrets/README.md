# Relic for Raycast

Search, copy, and save [Relic](https://withrelic.com) secrets from Raycast. The extension runs the Relic CLI on your Mac, which encrypts and decrypts every value.

## Setup

1. [Install the Relic CLI](https://docs.withrelic.com/introduction#installation).
2. Run `relic login`, then run `relic` once to enter your password.

The extension looks for `relic` in the Homebrew, install script, Bun, and npm locations. If yours is somewhere else, such as under nvm, set **Relic CLI Path** in the extension settings.

## Commands

| Command        | What it does                                                                      |
| -------------- | --------------------------------------------------------------------------------- |
| Search Secrets | Find a secret in an environment, then copy, paste, edit, or delete it             |
| Save Secret    | Add a secret to an environment                                                    |
| Search Vault   | Find a personal vault item, see what expires soon, reveal a field in the terminal |
| Add Vault Item | Save an API key, login, secret, or note                                           |

## Security

- New values go to the CLI over stdin, never in arguments.
- Copied values are marked as concealed, so Raycast leaves them out of Clipboard History.
- Project, environment, and folder names are cached on your Mac. Secret names, vault item names, and values are not.
- Vault values open only in a terminal, because `relic vault reveal` asks a person to confirm.

## Development

```sh
bun install
cd apps/raycast-extension
bun run dev
```

`bun run dev` needs macOS with Raycast installed. `bun run build`, `bun run lint`, and `bun test` run anywhere. See [PUBLISHING.md](https://github.com/heycupola/relic/blob/main/apps/raycast-extension/PUBLISHING.md) for the Raycast Store.
