<div align="center">

# GitHub Repository Search

**Find any GitHub repository from Raycast, narrow it with filters, and jump back to the ones you've opened before.**

[Features](#features) • [Requirements](#requirements) • [Quick Start](#quick-start) • [Usage](#usage)

</div>

---

## Features

- **Search all of GitHub** — results update as you type, with stars, primary language and last update on every row
- **Filters without memorizing syntax** — pick a language, owner, star count or fork setting from the Actions panel; each pick appears in the search bar as a GitHub qualifier (`language:rust`), so you can also type them yourself
- **Remembered filters** — the filters you pick stay in place the next time you open the command
- **Sort from the search bar** — Best Match, Most Stars, Most Forks, Recently Updated or Least Recently Updated
- **Visited repositories** — repositories you open are listed first, filtered by what you type
- **Open anywhere** — the repository, its pull requests, issues, wiki, projects or releases, or a web editor or code browser such as GitHub Dev, VS Code Web, CodeSandbox, DeepWiki, Gitpod, Replit or Sourcegraph
- **Clone quickly** — copy a `git clone` command or clone directly into VS Code, VS Code Insiders, or Cursor. Choose **Clone Editor** in the extension preferences to change the default from VS Code
- **GitHub Enterprise** — point the extension at your own GitHub host with a personal access token

---

## Compared with the GitHub Extension

Raycast's [GitHub extension](https://www.raycast.com/raycast/github) covers all of GitHub — pull requests, issues, notifications, workflows and more — and includes its own repository search. This extension does one thing: repository search, with qualifier filters you can pick or type, remembered filters, and support for GitHub Enterprise hosts. Install both if you like; they don't conflict.

---

## Requirements

- [Raycast](https://www.raycast.com/) installed
- A GitHub account. Sign in with GitHub when prompted, or set a personal access token in the preferences (required for GitHub Enterprise).

---

## Quick Start

1. Open Raycast and search for **"Search Repositories"**, optionally typing a query after it
2. The first time, sign in with GitHub when Raycast asks
3. Type a repository name, owner or keyword, then press `⏎` to open the result in your browser

---

## Usage

### Commands

| Command | Mode | Description |
| --- | --- | --- |
| Search Repositories | `view` | Search GitHub repositories and reopen ones you've visited. Takes an optional search query. |

### Search qualifiers

Anything GitHub's [repository search](https://docs.github.com/en/search-github/searching-on-github/searching-for-repositories) understands works in the search bar. The Filters actions write these for you:

| Filter | Qualifier | Example |
| --- | --- | --- |
| Language | `language:` | `language:rust` |
| Owner | `user:` or `org:` | `user:@me`, `org:raycast` |
| Stars | `stars:` | `stars:>1000` |
| Forks | `fork:` | `fork:true`, `fork:only` |

### Actions

On Windows, use Ctrl in place of ⌘ for the shortcuts below.

| Action | Shortcut | Description |
| --- | --- | --- |
| Open in Browser | `⏎` | Open the repository on GitHub |
| Open in… | `⌘ ⏎` | Open the repository in a web editor |
| Open Pull Requests | `⌘ ⇧ G` | Open the repository's pull requests |
| Open Issues | `⌘ I` | Open the repository's issues |
| Open Wiki | `⌘ ⇧ W` | Open the repository's wiki |
| Open Projects | `⌘ ⇧ P` | Open the repository's projects |
| Browse Releases | `⌘ ⇧ B` | List the repository's releases |
| View Release Detail | `⌘ ⇧ J` | Read the selected release notes |
| Copy Clone Command | `⌘ ⇧ ,` | Copy `git clone <url>` |
| Clone in VS Code / VS Code Insiders / Cursor | | Clone in the selected editor. Install that editor before using this action. |
| Copy Repository URL | `⌘ ⇧ C` | Copy the repository's URL |
| Copy Name with Owner | `⌘ ⌥ C` | Copy `owner/name` |
| Language | `⌘ ⇧ L` | Filter by primary language |
| Owner | `⌘ ⇧ U` | Filter to your repositories or one of your organizations |
| Stars | `⌘ ⇧ T` | Filter by star count |
| Forks | `⌘ ⇧ F` | Exclude, include or show only forks |
| Clear Filters | `⌃ ⇧ X` (macOS), `Ctrl Alt D` (Windows) | Remove every filter from the search bar |
| Clear Visited Repositories | | Remove your visited history, after a confirmation |

### Preferences

| Preference | Values | Default |
| --- | --- | --- |
| Clone Editor | VS Code, VS Code Insiders, Cursor | VS Code |
| Personal Access Token | Password | Empty (sign in with GitHub) |
| GitHub Base URL | Text, e.g. `https://github.acme-inc.com/api/v3` | Public GitHub |
| Limit to Owners | Comma-separated users or organizations | Empty |
| Additional Filters | Qualifiers added to every search | Empty |
| Debug Logging | Checkbox | Off |
