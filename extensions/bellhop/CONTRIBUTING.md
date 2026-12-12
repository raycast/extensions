# Contributing to Bellhop

## Development environment

Use macOS with Xcode and the Swift 6 toolchain. The Node baseline is 26.12.1. Use npm with the committed lockfile. A fresh build generates the Raycast environment declarations and compiles the Swift panel directly from source.

```sh
npm ci --ignore-scripts
npm run build
npm run typecheck
npm run lint
npm run check:quality
npm run test:coverage
npm run test:swift
npm run test:native
npm run test:hotkey
npm audit --audit-level=high
```

The two final integration tests display a short sample panel and require a logged-in macOS desktop. They never need Full Disk Access. Do not run an actual clear to test a contribution against a personal inbox.

- **Build** generates optimized commands, widgets, type declarations and the native helper. Run it before the packaging and hotkey checks.
- **Quality** checks ESLint with zero warnings, formatting, source documentation, manifest links, screenshot dimensions and allowed image metadata.
- **Coverage** uses the Node test runner and inline source maps for TSX. The suite gates 95% lines, 90% branches and 90% functions across the application. Treat untested failure or protection paths as gaps even above the thresholds.
- **Swift** verifies frame decoding, display duration and placement on displays with different origins. Native integration exercises invalid frames, rendering, the pending-to-final transition and dismissal. Swift coverage uses LLVM line and region reports. Some toolchains do not emit branch counters.
- **Hotkey** invokes the actual bundled command with Raycast callbacks and service requests replaced by controlled test doubles. The test uses SQLite, a temporary home, the file lock and the native panel. It does not simulate a physical keyboard shortcut.

## Change checklist

1. Describe the observable behavior and the failure you are preventing.
2. Add a focused regression test. Use the fixture builders under `tests/helpers`. They construct the small subset of the database schema used here. Archive fixtures use a binary plist header with synthetic payload bytes.
3. Cover permission failure, stale state and an empty selection when changing targeting. Confirm protected data survives in both stores.
4. Keep widget reads noninteractive and free of write-side effects. Check a narrow and a wide card. Preserve stable item identifiers when changing sort order.
5. Run the commands above, inspect the exact diff, and document any skipped checks. Never commit generated binaries, local support data, raw notification exports or credentials.
6. For screenshots, use only isolated sample inputs. Review all pixels, including the background, strip device and text metadata, and run the upstream Raycast metadata validator. Keep the screenshot source separate from the distributed code.
7. Update the changelog following [Raycast’s review guidelines](https://developers.raycast.com/basics/prepare-an-extension-for-store).

Use `npm run dev` to register a development version in Raycast. Keep private test fixtures separate from live installs. Verify the distribution build with non-destructive commands before submitting. See [Architecture](docs/ARCHITECTURE.md) and [Security](SECURITY.md) for trust boundaries.
