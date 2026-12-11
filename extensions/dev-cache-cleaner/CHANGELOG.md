# Dev Cache Cleaner Changelog

## [Reclaimable Space Widget] - {PR_MERGE_DATE}

- Reclaimable Space widget: in Root Search, the space the last scan found, the part Clean Safe Caches removes, and the free space on your disk with a ring for how full it is
- The widget reads the last scan and never scans on its own; a scan more than a day old shows a clock, with its age in the tooltip. Scan Caches and Clean Safe Caches are its actions
- Clean Safe Caches now saves its fresh scan as the last scan the widget and the menu bar read, and after cleaning keeps what each cache left, measured again: a cache a tool only pruned stays with its new size
- The Cache Status menu bar now scans again in the background once the last scan is a day old, so the menu bar and the widget stay current without opening Scan Caches
- The menu bar's safe total now counts what Clean Safe Caches removes, as the widget does
- Updated to `@raycast/api` 2.16.1

## [Raycast 2 Compatibility] - 2026-08-27

- Updated to `@raycast/api` 2.x

## [Initial Version] - 2026-05-12

- Scan Caches: full scan across 6 categories with detail panel, risk indicators, and selective cleanup
- Quick Clean: one-click cleanup of all safe caches
- Cache Status Menu Bar: daily refresh with total reclaimable space
- 22 build artifact types detected across project directories
- Package manager caches: npm, Yarn, pnpm, Homebrew, CocoaPods, pip, Composer
- Xcode: DerivedData, Archives, Device Support, Simulators
- Docker: images, containers, volumes, build cache
- Language caches: Gradle, Maven, Cargo, Go, Ruby
- System: user logs, application caches
- Configurable project paths and minimum artifact age
