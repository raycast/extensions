# Grove

[![CI](https://github.com/mathiasi/Grove/actions/workflows/ci.yml/badge.svg)](https://github.com/mathiasi/Grove/actions/workflows/ci.yml)

A [Raycast](https://www.raycast.com) extension for Windows and macOS that finds files across a
catalog of folders you choose (Launchy style) and shows which git repo, worktree and branch each
one is in. Built for people who keep many repos and many worktrees of each: `foo feature-x`
finds `Foo.sln` in the feature-x worktree, and Enter opens it, or switches to the Visual Studio
that already has it open.

The earlier PowerToys Command Palette version (C#) is in the git history up to commit `1f1151b`.

## Commands

| Command                  | What it does                                                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Search Grove**         | Search everything indexed. Every word must appear in the file name, repo, worktree, branch or a folder name. Give it a hotkey in Raycast's settings. |
| **Browse Grove by Repo** | Repos, then a repo's worktrees (main checkout first, with branches), then the items in one worktree. Items outside git are under **Not in git**.     |
| **Refresh Grove Index**  | A full rescan. Run it once to turn on Raycast's background refresh, every two hours.                                                                 |
| **Edit Grove Catalog**   | Opens `grove.json`.                                                                                                                                  |

### Results

- **Order:** what you last launched through Grove first, then items whose file name matches a
  word you typed, then the most recently modified. At most 200 results are shown.
- **Title:** the file name. When several results share it, the title adds what tells them
  apart: the last part of the branch (`Foo.sln · fasterSearch`, `Foo.sln · main` for the main
  checkout), then the repo, the worktree folder or the folder.
- **Subtitle:** repo · worktree (when its folder name differs from the repo) · branch · folder.
  Outside git, just the folder.
- **Tags:** `main` (green) for the main checkout, `worktree` (blue) for a linked worktree. A clock
  marks solutions that come from Visual Studio's recent list.
- Problems in `grove.json` are listed above the results, with the line and column.

### Enter and the other actions

Enter runs the first of these that applies:

1. the first matching open-with rule marked `"default": true`;
2. for `.sln` and `.slnx`: the preferred Visual Studio (Windows) or Rider (macOS, when installed).
   On Windows, if a running Visual Studio already has that solution open, Grove brings that
   window to the front instead of starting another instance;
3. otherwise the file opens the way the OS opens it.

The action panel (Ctrl+K / ⌘K) also has:

| Action                                                     | Windows      | macOS |
| ---------------------------------------------------------- | ------------ | ----- |
| Other Visual Studio installations, other matching rules    |              |       |
| Open worktree (or folder) in Explorer / Finder             | Ctrl+Shift+E | ⌘⇧E   |
| Open Terminal there (Windows Terminal / Terminal)          | Ctrl+Shift+T | ⌘⇧T   |
| Open the worktree (or folder) in VS Code                   | Ctrl+Shift+V | ⌘⇧V   |
| Copy path                                                  | Alt+Shift+C  | ⌘⌃C   |
| Copy branch name                                           | Ctrl+Shift+B | ⌘⇧B   |
| Run as administrator (`.exe .com .bat .cmd .ps1`, Windows) | Ctrl+Shift+A |       |
| Show the file in Explorer / Finder                         | Ctrl+Shift+R | ⌘⇧R   |
| Refresh the index                                          | Ctrl+R       | ⌘R    |
| Edit the catalog                                           | Ctrl+E       | ⌘E    |

Visual Studio switching goes through the Running Object Table, so a Visual Studio that runs
elevated (as administrator) can't be seen, and gets a new instance instead.

### Preferences

In Raycast's settings → Extensions → Grove:

- **Visual Studio** (Windows): also list the solutions in Visual Studio's recent list, even
  outside the catalog folders, plus the same solution in the repo's other worktrees. On by default.
- **Preferred Visual Studio** (Windows): which installation opens solutions: `newest`, a major
  version such as `18`, or an installation's instanceId.

## The catalog: grove.json

`grove.json` sits in Grove's data folder, which Raycast gives each extension:
`%LOCALAPPDATA%\Raycast\extensions\grove` on Windows, Raycast's support folder on macOS. It is
created with comments and defaults the first time Grove runs; **Edit Grove Catalog** opens it.
Changes are picked up the next time Grove opens.

```jsonc
{
  "catalog": [
    {
      "path": "D:\\src", // folder to scan; ~ and %VAR% (Windows) or $VAR (macOS) work
      "patterns": "*.sln;*.slnx", // file patterns separated by ';' or ','
      "depth": 10, // folder levels to descend; restarts at every worktree root
      "folders": "repoRoots", // "none" | "repoRoots" (each checkout) | "all" (every folder)
      "exclude": [], // full paths to leave out, with everything below them
    },
  ],
  "skipFolderNames": ["bin", "obj", "node_modules", ".git", ".vs", "packages"],
  "openWith": [
    {
      "pattern": "*.code-workspace", // file patterns, as in the catalog
      "name": "Open in VS Code", // optional; defaults to "Open with <command>"
      "command": "code", // found on PATH; environment variables work
      "args": "\"{path}\"", // passed as written (split like a shell on macOS)
      "workingDir": "{worktree}", // optional; defaults to {dir}
      "default": true, // replaces Enter for matching files
    },
  ],
}
```

Placeholders in `command`, `args` and `workingDir`: `{path}` `{dir}` `{worktree}` `{name}`
`{repo}` `{branch}`. Outside git, `{worktree}` is the item's folder and `{repo}` and `{branch}`
are empty. Comments and trailing commas are allowed; an unknown property or a wrong type is
reported with its line and column.

Every git worktree of every repo found is indexed too, wherever it lives (worktrees are often
outside the catalog folder), and the depth count starts again at each worktree root. Grove reads
git's files directly and never runs git.

## How the index stays fresh

- **The first time:** a full scan, saved to `index.json` in the data folder. Later opens show it
  at once.
- **Every time Search or Browse opens**, after showing the saved index, a few hundred
  timestamp reads (about 20 ms):
  - each worktree's `HEAD`: a branch switch is picked up without a rescan;
  - each worktree's git `index`: a checkout, pull, commit or add rescans just that worktree;
  - each repo's `worktrees` folder: new and removed worktrees;
  - each catalog folder: a new clone triggers a full rescan.
- **A full rescan:** when Grove opens and the last full rescan is more than six hours old, when
  the catalog in `grove.json` changes, on **Refresh**, and every two hours in the background. It
  catches new untracked files and changes in folders outside git.

Full rescans always run in the **Refresh Grove Index** command, in the background: Raycast stops
a view as soon as its window closes, but lets a command without a view run to the end. An open
list shows the new index as soon as the rescan saves it. Raycast's two-hourly background
refresh starts out off. It comes on once you run **Refresh Grove Index** yourself, or when you
turn it on in that command's settings.

On a catalog of about 250,000 folders and 340 worktree roots, a full scan takes about 8 s, the
check on open about 20 ms, and a search keystroke a few milliseconds.

`grove.log`, next to `grove.json`, records scans, failed launches and, for every Visual Studio
switch, what the Running Object Table showed and which focus step worked.

## Development

Prerequisites:

- Raycast (Windows or macOS) and Node.js 22.22 or later, with git on PATH (the tests use it).
- Windows, to build the Visual Studio helper in `rust/`: Rust from [rustup](https://rustup.rs)
  with the `x86_64-pc-windows-msvc` target, and Visual Studio's C++ build tools for the linker.
  Raycast compiles it as part of the extension build.

```powershell
npm install
npm run dev          # build, load into Raycast, rebuild on save
```

`npm run dev` adds Grove to Raycast for as long as it runs. Then open Raycast's settings →
Extensions → Grove to give **Search Grove** a hotkey.

| Script               | What it does                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| `npm test`           | Vitest. The tests build real repos, worktrees and submodules in temp folders, with an isolated git config. |
| `npm run lint`       | ESLint and Prettier.                                                                                       |
| `npm run typecheck`  | TypeScript, sources and tests.                                                                             |
| `npm run build`      | `ray build` (on Windows this also compiles the Rust helper).                                               |
| `npm run lint:store` | Raycast's own checks, which include store rules such as the author name.                                   |

Layout:

- `src/core/`: everything that doesn't need Raycast: the `grove.json` parser, git
  classification, the scanner, the index and its freshness check, search and titles, and the
  launch planner and process start. Unit-tested.
- `src/ui/` and `src/*.tsx`: the Raycast commands.
- `rust/`: the Windows helper that finds the Visual Studio with a solution open and brings it
  to the front (Raycast's Rust support).
- `test/`: Vitest tests. `GROVE_BENCH_ROOT=<folder> npx vitest run test/benchmark.test.ts`
  times a scan of a real folder.

CI (`.github/workflows/ci.yml`) runs lint, build, type check and tests on Windows and macOS for
every push to `main` and every pull request; on Windows it also runs rustfmt and Clippy on the
helper.

### Continuous delivery

CD (`.github/workflows/cd.yml`) runs after CI succeeds on `main`. It uses Raycast's official
publisher to create or update a draft pull request in `raycast/extensions`. Before the first run:

1. Create a classic GitHub personal access token with the `repo` scope.
2. Add it as the repository secret `RAYCAST_GITHUB_TOKEN` under **Settings → Secrets and variables →
   Actions**.

The publisher creates or reuses your `raycast-extensions` fork. Complete the draft PR's description
and mark it ready for review; Grove becomes available in the Store after Raycast approves and merges
the PR. Update `CHANGELOG.md` for subsequent Store submissions. If changes are made upstream, run
`npx @raycast/api@latest pull-contributions` before the next publish.

### Windows tester releases

Tags matching `v*-test.*` build a Windows bundle and attach it to a GitHub prerelease. To publish
one from the current commit:

```powershell
git tag v0.1.0-test.1
git push origin v0.1.0-test.1
```

Testers can download `grove-windows.rayext` from the repository's
[Releases page](https://github.com/mathiasi/Grove/releases), extract it to a permanent folder, run
**Import Extension** in Raycast, and select the extracted folder containing `package.json`. They
need Raycast but not Node.js, npm or Rust. Imported builds do not update automatically; import a
newer prerelease to update.

## License

[MIT](LICENSE)
