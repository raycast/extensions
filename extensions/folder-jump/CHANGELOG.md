# Folder Jump Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Search Folders with its own index, including hidden folders that Spotlight skips
- Ranking modelled on VS Code Quick Open / JetBrains Go to File (exact, prefix, whole word, camelCase, path and multi-word queries)
- Search by meaning: your keywords, project descriptions (README, manifests, git remote) and learned picks
- Result tags explain why a folder matched (keyword: …, README: …, learned from "…")
- Frecency and optional zoxide boost
- Global ignore file (gitignore syntax), per-folder .fdignore/.ignore, optional .gitignore, Exclude Folder action
- Background index refresh every 30 minutes; uses fd when installed, built-in scanner otherwise
