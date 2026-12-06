# Performance

## Targets (v2.9)

| Target                     | Result                                                                                                                                                                                | How it's checked                                                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Command startup ≤ 300 ms   | Slowest of 65 commands loads in about 33 ms                                                                                                                                           | `npm run build && npm run measure:startup` loads each bundle in a fresh Node process three times (median) with a stub Raycast API; fails above 300 ms. Runs in CI                                   |
| Core logic coverage ≥ 95%  | 95.1% of lines (89.8% of functions) across the filesystem, operations, rename, archive, organize, scan, workflow, PDF, native, media, search, security, sync and intelligence engines | `npm run test:coverage` (CI) fails below 95% lines / 89% functions                                                                                                                                  |
| 100,000 files              | Passes; see below                                                                                                                                                                     | `npm run stress` (local only; set `FILEKIT_STRESS_FILES` for other sizes)                                                                                                                           |
| 0 silent overwrites        | Enforced                                                                                                                                                                              | `tests/unit/safety-audit.test.ts`, plus randomized tests in `tests/integration/properties.test.ts` that renames never collide, moves never lose a file, and a mirror sync keeps every replaced file |
| Every command opens        | Enforced                                                                                                                                                                              | `tests/unit/commands-render.test.ts` renders each view command's first screen and loads every no-view command and AI tool                                                                           |
| 0 mandatory external tools | Enforced by design                                                                                                                                                                    | Core features use built-in macOS frameworks and tools; ffmpeg, Ghostscript and cwebp only add options                                                                                               |

Measured on an Apple Silicon Mac; startup is module evaluation only, not Raycast's own window time.

## 100,000-file stress test

2,000 folders of 50 small files each, a worst case for duplicate detection because thousands of files share each size.

| Step                                 |  Time | Extra heap |
| ------------------------------------ | ----: | ---------: |
| Create the files                     | 9.3 s |          – |
| Walk                                 | 2.0 s |      83 MB |
| Analyze Folder                       | 1.6 s |       4 MB |
| Search (scan, by name)               | 1.5 s |       8 MB |
| Compare & Sync (compare with itself) | 1.9 s |      25 MB |
| Find Duplicates                      |  21 s |     137 MB |

Peak resident memory was 411 MB. Find Duplicates is the slowest because it has to open nearly every file when sizes collide; files up to 64 KB are hashed once (v2.9 removed a second pass), and larger files are only fully hashed when their first and last 64 KB match.

## Design choices that keep FileKit fast

- Folder scans stream with `opendir`, never load a whole tree, and stop at 200,000 items.
- Hashing and Spotlight lookups run with bounded concurrency (4, or 8 for the small first-pass reads in Find Duplicates).
- Duplicate detection only hashes files that already share a size, and reads the first and last 64 KB before hashing whole files.
- Converter tool detection is cached for a day; Diagnostics → Run Again refreshes it.
- Large results are capped in lists (for example the 1,000 first search matches) instead of rendering everything.
