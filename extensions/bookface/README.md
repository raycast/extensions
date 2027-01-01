# Bookface for Raycast

<div align="center">
  <a href="https://github.com/chrismessina">
    <img src="https://img.shields.io/github/followers/chrismessina?label=Follow%20chrismessina&style=social" alt="Follow @chrismessina">
  </a>
  <a href="https://github.com/chrismessina/raycast-bookface/stargazers">
    <img src="https://img.shields.io/github/stars/chrismessina/raycast-bookface?style=social" alt="Stars">
  </a>
  <a href="https://www.raycast.com/chrismessina/bookface">
    <img src="https://img.shields.io/badge/Raycast-Store-red.svg" alt="Bookface on Raycast store.">
  </a>
</div>

Search Bookface and chat with the YC Agent within Raycast.

An unofficial Raycast extension for the YC CLI. This is not affiliated with or endorsed by Y Combinator.

You need a Bookface account to use the CLI and this extension.

## What can it do?

- **Ask YC Agent** — ask the YC agent questions about the network, investors, fundraising, and more. Each answer shows what the agent searched to ground its response.
- **Search YC** — search Bookface for people, YC and non-YC companies, posts, deals, schools, employers, Startup Library articles, and Knowledge Base entries. Filter by type, open any result inside Raycast and move to related people and companies, show or hide a sidebar, or export a type's full result set as CSV.
- **YC Account** — show the currently logged-in Bookface user.
- **Log out of YC** — clear your stored YC CLI credentials (with a confirmation).

## Who can use it?

This extension is for **YC alumni and founders with active Bookface access**. It wraps the official [`yc` CLI](https://bookface.ycombinator.com/cli) and uses the credentials stored at `~/.yc/credentials.json` after you sign in. You will not be able to authenticate without an existing YC account.

## A note on data use

Please respect the [YC founder ethics policy](https://bookface.ycombinator.com). **Scraping the alumni database and spamming YC alums is a violation of the founder ethics policy and can get you removed from YC.** This extension is intended for the same use cases as Bookface itself — finding people and companies you have a legitimate reason to reach.

## Setup

### 1. Install the `yc` CLI

```bash
curl -fsSL https://bookface.ycombinator.com/cli/install.sh | bash
```

The installer symlinks `yc` into `~/.local/bin/yc`. If you already have a `yc` on your `PATH` it falls back to installing as `ycp`.

### 2. Log in once

```bash
yc login
```

This opens your browser for OAuth (with a `--device` flag for headless/remote shells). Tokens are stored at `~/.yc/credentials.json` and refreshed automatically — the extension never touches them directly. To sign out, run `yc logout`.

### 3. Open Raycast

Run **Search YC**, **Ask YC Agent**, or **YC Account**. If the extension can't find the binary or you're not logged in, every command surfaces a clear empty state with the right command to copy and paste.

## Preferences

| Preference           | Description                                                                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **yc CLI Path**      | Optional absolute path to the `yc` binary. If empty, the extension searches `$PATH` for `yc` or `ycp`, then falls back to `~/.local/bin`, `/opt/homebrew/bin`, and `/usr/local/bin`. |
| **Debug Logging**    | Logs each `yc` invocation, output size, and parse results to the Raycast console for diagnostics. Sensitive values are redacted. Off by default.                                     |
| **Strict Redaction** | Also hides URL query strings and fragments in the debug log. Turn it on before reproducing an issue, then share only the new log lines.                                              |

Set it from Raycast → Extensions → Bookface if you've installed the binary somewhere unusual.

## Tips

- Enter opens the selected result inside Raycast. From there, **View …** actions open related founders, companies, and authors.
- ⌘⇧D shows or hides a sidebar with type-specific details for the selected result. ⌘⇧Y hides the details rows so a post or article gets the whole sidebar.
- ⌘⇧. copies the Bookface URL; ⌘⇧M copies it as a Markdown link.
- With a type filter selected in Search, ⌘⇧E exports that type's full result set as CSV (⌘⇧C copies it) — useful for pulling every matching company, founder, or deal, not just the first page.
- The "Search YC" command remembers your recent searches; "Ask YC Agent" remembers your recent questions.

## Troubleshooting

- **"yc CLI Not Found"** — install the CLI (see above), or set the **yc CLI Path** preference if it lives in a non-standard location.
- **"Not Logged In"** — run `yc login` (or `yc login --device` on remote shells), then re-run the command.
- **Search errors** — every failure toast includes a "Copy Error" action; paste the message into a `yc` issue if it persists.

## Credits

Built around the [YC CLI](https://bookface.ycombinator.com/cli). Issues with data freshness or auth flows are best [reported upstream to YC](mailto:software@ycombinator.com); issues with the Raycast Extension [belong here](https://github.com/raycast/extensions/issues/new?body=%3C%21--%0APlease+update+the+title+above+to+concisely+describe+the+issue%0A--%3E%0A%0A%23%23%23+Extension%0A%0Ahttps%3A%2F%2Fwww.raycast.com%2Fchrismessina%2Fbookface%0A%0A%23%23%23+Description%0A%0A%3C%21--%0APlease+provide+a+clear+and+concise+description+of+what+the+bug+is.+Include%0Ascreenshots+if+needed.+Please+test+using+the+latest+version+of+the+extension%2C+Raycast+and+API.%0A--%3E%0A%0A%23%23%23+Steps+To+Reproduce%0A%0A%3C%21--%0AYour+bug+will+get+fixed+much+faster+if+the+extension+author+can+easily+reproduce+it.+Issues+without+reproduction+steps+may+be+immediately+closed+as+not+actionable.%0A--%3E%0A%0A1.+In+this+environment...%0A2.+With+this+config...%0A3.+Run+%27...%27%0A4.+See+error...%0A%0A%23%23%23+Current+Behaviour%0A%0A%23%23%23+Expected+Behaviour%0A%0A%23%23%23+Raycast+version%0AVersion%3A+2.16.2.0%0APlatform%3A+%5BUnreleased%5D+macOS+27+27.2.1+arm64%0A%0A&title=%5BBookface%5D+&template=extension_bug_report.yml&raycast-version=2.16.2.0&os-version=macOS+%5BUnreleased%5D+macOS+27+27.2.1+arm64&labels=extension%2Cbug&type=Bug&extension-url=https%3A%2F%2Fwww.raycast.com%2Fchrismessina%2Fbookface).
