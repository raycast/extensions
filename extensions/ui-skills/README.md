# UI Skills for Raycast

Search curated design engineering skills from [ui-skills.com](https://www.ui-skills.com/) without leaving Raycast. Preview each skill's `SKILL.md`, copy its install command, or grab the raw markdown to paste into your AI assistant.

## Features

- Search the full UI Skills catalog (1,000+ skills from 140+ authors) by skill name, author, or what the skill does
- Filter results by author with the owner dropdown
- Preview `SKILL.md` inside Raycast, with parsed frontmatter (description, license, version, compatibility, allowed tools)
- Copy the install command (`npx skills add <repo> --skill <name>`) with one keystroke
- Copy the full `SKILL.md` contents to paste into any AI chat without installing anything
- Copy the UI Skills CLI command (`npx ui-skills get <owner/name>`)
- Open the skill page on UI Skills, the raw `SKILL.md`, or the source repository on GitHub

## Commands

### Search UI Skills

Search the live [UI Skills registry](https://www.ui-skills.com/skills/registry.txt). Results update instantly as you type and can be narrowed to a single author.

| Action | Shortcut | What it does |
| --- | --- | --- |
| View Skill | Enter | Opens the detail view with the rendered `SKILL.md` and metadata |
| Copy Install Command | `⌘⇧I` | Copies `npx skills add https://github.com/<owner>/<repo> --skill <name>` |
| Copy Skill Contents | `⌘⇧C` | Copies the full raw `SKILL.md` (fetched on demand) |
| Copy UI Skills CLI Command | `⌘⇧K` | Copies `npx ui-skills get <owner/name>` |
| Open on UI Skills | `⌘O` | Opens the skill's page on ui-skills.com |
| Open SKILL.md | `⌘⇧O` | Opens the raw markdown source |
| Open Repository | — | Opens the hosting GitHub repository |

## Why a separate extension?

[Skills](https://www.raycast.com/keito4/skills) covers the general [skills.sh](https://skills.sh/) marketplace — installing and managing skills across agents, plugins, and package validation. UI Skills is a different, design-engineering-only catalog from [ui-skills.com](https://www.ui-skills.com/) with its own registry, curation, and CLI (`npx ui-skills`). This extension is deliberately search-only: a single command with no preferences, tokens, or install management, built around the UI Skills registry — instant results from a bundled snapshot, install commands derived from each skill's source repository (including alias entries and non-GitHub fallbacks), and one-keystroke copying of the full `SKILL.md`.

## How it works

- A bundled registry snapshot makes skills available immediately, including offline. The live registry (`https://www.ui-skills.com/skills/registry.txt`) refreshes in the background and is cached by Raycast. Scroll through all matching results.
- Search runs locally over the registry. Every meaningful word you type is matched against the skill name, author, slug, and description, with name matches ranking first. If nothing matches every word, the closest partial matches are shown instead, so queries like "animate list reordering" still surface useful skills.
- `SKILL.md` files are fetched from their published raw URLs only when you open a detail view or copy their contents. No API key or configuration is required.
- Install commands are offered for GitHub-hosted `SKILL.md` files. Other entries, including reference documents and non-GitHub sources, use the UI Skills CLI command and skill page instead.
- The **Open Repository** action appears for skills hosted on GitHub, including monorepos that contain many skills.

## Credits

Inspired by the [Skills](https://www.raycast.com/keito4/skills) Raycast extension (`extensions/skills` in `raycast/extensions`). The logo, data, and skill content come from [UI Skills](https://www.ui-skills.com/) by [ibelick](https://github.com/ibelick/ui-skills).
