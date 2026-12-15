// Default rules written to the global ignore file on first run.
// Gitignore syntax. Patterns without a leading "/" match at any depth;
// patterns with a leading "/" are anchored to each search root (usually your home folder).
export const DEFAULT_IGNORE = `# Folder Jump — global ignore rules (gitignore syntax)
#
# - "name/"   skips every folder called "name", at any depth
# - "/a/b/"   skips the folder a/b directly under a search root (e.g. ~/a/b)
# - "!rule"   re-includes something an earlier rule skipped
#
# You can also drop a .fdignore or .ignore file into any folder to skip things below it.
# Folders hidden with "Exclude Folder from Index" are listed in ~/.config/folder-jump/excluded.
# After editing, run "Refresh Folder Index" or press ⌘R in Search Folders.

# Version control internals
.git/
.hg/
.svn/

# Dependencies and package caches
node_modules/
bower_components/
vendor/
Pods/
.pnpm-store/
.yarn/cache/
.npm/
.cache/
.gradle/
.m2/repository/
.cargo/registry/
.rustup/
.volta/
.nvm/versions/
.pyenv/versions/
__pycache__/
.venv/
venv/
.tox/
.mypy_cache/
.pytest_cache/
.ruff_cache/

# Build output
.next/
.nuxt/
.turbo/
.parcel-cache/
dist/
build/
out/
target/
coverage/
DerivedData/

# macOS and app data under the home folder
/Library/
/Applications/
/.Trash/
/Pictures/Photos Library.photoslibrary/
/Music/Music/
/Movies/TV/

# Editor and tool state that is large and rarely searched
/.vscode/extensions/
/.cursor/extensions/
/.windsurf/extensions/
/.composer/cache/
/.docker/
/.orbstack/
/.local/share/
/.codex/sessions/
/.claude/projects/
`;

export const DEFAULT_KEYWORDS = `# Folder Jump — your own keywords
#
# One mapping per line:   keyword   path
# - The path can start with ~ or be relative to your home folder.
# - A keyword may point to several folders; the one you use more wins.
# - Typing the keyword exactly puts the folder at the top.
#
# Examples:
# ssh       ~/.ssh
# dotfiles  ~/.config
`;

// Files that mark a folder as a project root, and where its description comes from.
export const PROJECT_MARKERS = [
  ".git",
  "package.json",
  "composer.json",
  "pyproject.toml",
  "Cargo.toml",
  "go.mod",
  "Gemfile",
  "pom.xml",
  "build.gradle",
];

export const README_NAMES = ["README.md", "readme.md", "README.MD", "Readme.md", "README.rst", "README.txt", "README"];

export const DEFAULT_EXCLUDED = `# Folder Jump — folders hidden with "Exclude Folder from Index"
# One path per line (~ is your home folder). Delete a line to bring the folder back, then press ⌘R in Search Folders.
`;
