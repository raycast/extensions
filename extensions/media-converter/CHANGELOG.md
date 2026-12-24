# Media Converter Changelog

## [Media Doctor and image privacy controls] - {PR_MERGE_DATE}

- **Media Doctor** replaces Inspect Media. Get a quick diagnosis, run a full local playback check, or press ⌘ I for technical details.
- Choose whether to preserve image metadata, remove location tags with ExifTool, or strip metadata. Set modification dates independently for each conversion.
- Review the destination, metadata settings, and ordered merge inputs before approving AI operations.
- Recover from interrupted FFmpeg setup, use Homebrew’s WebP encoder when available, and get clearer guidance when subtitle burning is unavailable.

## [AV1 video support, lossless Trim in Edit Media, and Windows FFmpeg fixes] - 2026-12-03

### Added

- **Video Codec** selector for `.mp4` and `.mkv` outputs in Advanced Mode (`H.264`, `H.265 / HEVC`, `AV1 (CPU)`, plus hardware-detected NVIDIA NVENC options for `H.264`, `H.265 / HEVC`, and `AV1`), and a **Default Video Codec** preference.
- **Trim** operation in **Edit Media** for lossless stream-copy (`-c copy`) trimming of video and audio, with an optional **Replace original file** checkbox (off by default; moves the original to Trash / Recycle Bin).
- Optional **Replace original file** checkbox in **Convert Media** and **Manage Presets** (off by default; moves the original to Trash / Recycle Bin after conversion succeeds and reuses the original filename when format and folder match).
- `.heic` image input support on Windows and Linux when FFmpeg 7.0+ is installed (converting to JPG, PNG, WebP, TIFF, or AVIF, and resizing/cropping in **Edit Media**).
- Show the resolved FFmpeg CRF/CQ value next to each percentage in the Advanced Mode **Quality** dropdown (e.g. `45 (CRF 28)` or `30 (CQ 36)`).

### Changed

- `.mp4` outputs now include `-movflags +faststart` for faster streaming playback, and H.265 `.mp4` outputs include `-tag:v hvc1` for broader player compatibility.
- Clarified the **Encoding Preset** tooltip to explain how slower vs. faster presets affect encoding time, file size, and quality.

### Fixed

- Windows FFmpeg detection now checks `PATH`, scans WinGet's `Packages` directory without wildcard paths, resolves the real `AppData\Local` path via `os.homedir()` under MSIX, and recognizes FFmpeg git-master version strings (`N-…`).

## [Fix WebP and AVIF with FFmpeg builds missing encoders] - 2026-11-11

- AVIF images now use libsvtav1 when FFmpeg has no libaom-av1, as in Homebrew's `ffmpeg` formula, instead of failing
- WebP conversion with an FFmpeg build that has no libwebp now explains which encoder is missing and how to point the extension at a build that has it, instead of showing the raw FFmpeg error

## [Bug Fix] - 2026-11-06

- Fixed "Input link parameters do not match" crash when merging video files that have different resolutions. The re-encode path now fits all inputs to the first video's dimensions before concatenating them, letterboxing clips with a different aspect ratio (including rotated portrait videos) instead of stretching them.

## Video Editing Controls - 2026-09-24

- Extend Edit Media playback speeds from 0.25×–4× to 0.25×–40× with synchronized audio.
- Add Change Frame Rate with 24, 30, and 60 fps outputs, and Remove Audio for silent videos.
- Allow frame-rate changes and audio removal alongside video speed changes.
- Calculate editing progress using the expected output duration when changing speed.

## [1.7.0] - 2026-07-23

### Added

- **Inspect Media** command for container, duration, bitrate, stream, codec, dimension, frame-rate, audio, subtitle, and metadata details.
- Approximate **Target Size** video conversion using a duration-aware two-pass bitrate calculation.
- Persistent **Conversion Queue** with sequential processing, reordering, cancellation, retry, completed-output actions, and recovery for interrupted jobs.
- **Edit Media** command with resize/crop, 0.25×–4× speed changes, audio extraction, LUFS normalization, subtitle burning, and subtitle-stream removal.
- Target-size support in the `convert-media` AI tool.
- Edit operations are recorded in conversion history.

### Changed

- Conversion, merge, and editing processes use argument-based child processes instead of shell command execution.
- Long-running forms keep their cancel action visible while processing.
- Stored history, presets, and queue data are validated before use.
- AVI output now uses FFmpeg's built-in MPEG-4 encoder so it works with the bundled FFmpeg binary.
- Updated runtime and development dependencies to resolve all known production security advisories.

### Tests

- Expanded unit coverage for process execution, storage validation, target-size planning, media inspection, queue persistence, and edit command construction.
- Expanded the real-FFmpeg smoke suite to cover inspection, target-size conversion, and all editing operations.

## [1.6.1] - 2026-04-28

### Fixed

- **Convert Media** now reliably pre-fills the file picker with files selected in Finder, even when Raycast provides the Finder selection after the form initially renders. The same delayed prefill handling also applies to **Merge Media**.

## [1.6.0] - 2026-04-27

### Added

- New command **Merge Media** to concatenate multiple video or audio files into a single file. Automatically uses fast FFmpeg stream-copy when all inputs share codec/resolution/fps/sample-rate; falls back to a full re-encode via the concat filter otherwise. A "Force re-encode" toggle is available.
- New command **View Conversion History** showing your recent conversions grouped by day, with actions: Open file, Show in Finder, Re-run with same settings, Copy FFmpeg command, Remove, Clear all.
- New command **Manage Presets** for browsing/creating/editing/deleting conversion presets. Ships with curated built-in presets: Web Image (WebP 80), Web Image (JPG 80), Email-friendly Video (MP4), WhatsApp Video (MP4), Podcast (MP3 192 VBR), Lossless Audio (FLAC), Twitter/X GIF, Voice Memo (M4A 96k).
- In the Convert Media form:
  - **Preset** dropdown (built-in + user presets filtered to the current file type) with a "Save Settings as Preset…" action (⌘S) that captures the current form state.
  - **Trim** fields (Start / End) accepting `HH:MM:SS[.mmm]` or bare seconds, with validation and live preview of the resulting duration.
  - **Save to** dropdown: same folder as input (default), preferences custom folder, or a per-run override folder.
  - **Strip metadata** checkbox that wires `-map_metadata -1` through for video/audio/image (and a best-effort strip for HEIC via `sips`).
  - Live progress percentage and ETA in the toast while converting videos or GIFs.
  - Success toast now reports size savings, e.g. "saved 42.3 MB (58%)".
- **Video → GIF** output. Select `.gif` when converting a video and choose fps, width, and loop behaviour. Uses FFmpeg's `palettegen` + `paletteuse` pipeline for clean, low-size GIFs.
- New AI tool **Merge Media** (`merge-media`) and extended `convert-media` tool with `outputDir`, `stripMetadata`, `trimStart`, `trimEnd`, `presetId`, `gifFps`, `gifWidth`, `gifLoop` parameters.
- New extension preferences:
  - `Default GIF FPS`
  - `Default GIF Width`
  - `Default Output Location` (`Same folder as input` / `Custom folder`)
  - `Custom Output Folder`
  - `Strip Metadata By Default`

### API Changes

- `convertMedia` now takes an options bag as its fourth argument (`{ returnCommandString?, outputDir?, stripMetadata?, trim?, onProgress? }`) instead of a boolean. The simple 3-argument form still works with the same defaults.
- Added `src/utils/ffmpegRun.ts` with `runFFmpegWithProgress` (spawns FFmpeg and streams `-progress pipe:1` updates back) and `probeDurationSec` (parses `ffmpeg -i` stderr).
- Added `src/utils/convertBatch.ts` — shared batch orchestrator that owns history logging, size tracking, progress reporting, and the success summary toast. Consumed by both the Convert Media form and future programmatic callers.
- Added `src/utils/history.ts`, `src/utils/presets.ts`, `src/utils/merge.ts`, `src/utils/time.ts`, `src/utils/format.ts`.
- Extended `types/media.ts` with `GifQuality`, `TrimOptions`, `Preset`, `OutputGifExtension`, `OutputCategory`, and `getOutputCategory()`.
- Built-in presets live in `src/config/built-in-presets.json`.

### Fixed

- **Audio-only merges** via the concat filter failed with `Stream specifier ':v:0' matches no streams` because the filter graph always requested a video stream, even for WAV/MP3/FLAC inputs. The re-encode merge now emits an audio-only filter graph when the output format is audio.

### Tests

- Added unit tests (Node's built-in test runner via `tsx`) covering time parsing, byte/size formatting, FFmpeg stdout/stderr parsers, merge stream-info helpers, media type helpers, and built-in preset validation.
- Added `npm run test:smoke` — generates tiny fixtures with FFmpeg itself and exercises `convertMedia`/`mergeMedia` end-to-end (webm, GIF, trim, strip-metadata, stream-copy merge, re-encode merge, audio merge, progress callbacks).
- Added `TESTING.md` with the manual UI checklist for every command.
- Extended `ai.evals` with cases covering GIF parameters, trim, strip-metadata, audio merge, video merge, and the `forceReencode` flag.

## [1.5.4] - 2026-03-05

### Added

- New extension preferences:
  - `Default Image Output Format`
  - `Default JPG Quality`
  - `Default WEBP Quality`
  - `Default PNG Variant`
  - `Default HEIC Quality (macOS only)`
  - `Default TIFF Compression`
  - `Default AVIF Quality`
  - `Default Audio Output Format`
  - `Default Audio Quality Preset (Simple Mode)`
  - `Default Video Output Format`
  - `Default Video Quality Preset (Simple Mode)`

### Fixed

- In simple mode, video quality now stays aligned with the selected simple quality level when changing output format (instead of resetting to the default level).
- Non-macOS image default output format now safely falls back from `.heic` to `.jpg` to avoid invalid dropdown states.
- Image default quality now reads directly from per-format preferences instead of cross-format mapping heuristics.

### API Changes

- Added `src/config/image-preferences.json` as the single source of truth for image preference metadata and value domains.
- Added `scripts/generate-image-preferences.mjs` to generate/check image preferences in `package.json`.
- Refactored `getDefaultImageQuality()` to resolve defaults by output format (`.jpg`, `.webp`, `.png`, `.heic`, `.tiff`, `.avif`) and validate configured values against shared domains.

## [1.5.3] - 2026-02-25

### Added

- New extension preferences:
  - `Default Image Output Format`
  - `Default Image Quality`
  - `Default Video Output Format`
  - `Default Video Quality Preset (Simple Mode)`
- `Default Image Quality` now supports detailed values (`Lossless (when supported)`, `100` to `0`, `PNG-24`, `PNG-8`, `TIFF Deflate`, `TIFF LZW`) to better match the in-form quality choices.

### Fixed

- In simple mode, video quality now stays aligned with the selected simple quality level when changing output format (instead of resetting to the default level).
- Non-macOS image default output format now safely falls back from `.heic` to `.jpg` to avoid invalid dropdown states.
- Format-specific image quality values now fall back to each format's `DEFAULT_QUALITIES` when the selected value is not applicable to the current output format.

### API Changes

- Added centralized image preference parsing in `getDefaultImageQuality()` to map preference values into format-specific quality settings while preserving legacy preset compatibility (`lowest` to `highest`).

## [1.5.2] - 2025-10-31

### Added

- `Copy FFmpeg Command` action in the Converter Form, to allow the user to inspect the command or run it by themselves in terminal.

### Fixed

- CRF option removed from AVI as it is not actually available
- Applied `-pix_fmt yuv420p` to all videos except `.mov` to broaden support when converting from specific/unsupported video codecs

### API Changes

- Simplified/centralized a `buildVideoQuality` factory for the AI tool
  - Tidied up some logic in `convert-media.ts` (the AI tool)
- Tidied up some unused exports (some were left because they will definitely come in handy in future updates)

## [1.5.1] - 2025-08-25

### Fixed

- Simple quality not being properly applied

## [1.5.0] - 2025-08-12

### Added

- Video conversion quality settings
- "More Conversion Settings (Advanced)": by default, video and audio will only show "lowest", "low", "medium", "high" and "highest" quality settings. By enabling "More Conversion Settings (Advanced)" in the extension preferences, the user will be shown a more fully-featured quality settings page, including CRF/VBR/VBR-2-PASS encoding mode, bitrate and more for video; bitrate, sample rate, bit depth, and more for audio
- Added lots more of supported formats as inputs

### API Changes

- New type system for centralized values

## [1.4.2] - 2025-06-27

### Added

- Specify custom FFmpeg path from the Raycast app's extension preferences (optional)

### Removed

- FFmpegInstallPage.tsx: a page for specifying a custom FFmpeg path. Replaced by the proper handling of user preferences.

### API Changes

- Re-flowed the lost FFmpeg handling to HelloPage.tsx, previously at FFmpegInstallPage.tsx

## [1.4.1] - 2025-06-26

Publish on windows

## [1.4.0] - 2025-06-25

Major rework of the installation of FFmpeg (way more streamline for non-brew users), future-proof (for when Raycast will support more platforms than MacOS)

### Added

- New auto-installation of FFmpeg (extension dependency)
- Auto-detect and auto-use of system FFmpeg if found on system and version 6.0+
- Possibility to give the extension a custom path to a FFmpeg 6.0+ binary executable (on the Welcome page, under actions, &#9881; Specify Local FFmpeg Path (Advanced))
- Icons for all actions

### Removed

- The previous 'NotInstalled.tsx' page, where the user would be guided to install FFmpeg via Homebrew. This has been replaced by the auto-detection or auto-installation
- Converting to .HEIC is now only possible on MacOS (not an issue since at the time of writing, Raycast is MacOS only). This is because HEIC is patent-encumbered and MacOS is the only OS (that we know of) that has a built-in utility containing libvips compiled with support for libheif, libde265 and x265

### API Changes

- Custom FFmpeg installation to environment.supportPath using a customised version of the [ffmpeg-static npm package](https://www.npmjs.com/package/ffmpeg-static)
- Added more categories to the extension

## [1.3.0] - 2025-05-27

### Added

- Support for .jpeg, .tif, .bmp files as input (not to be mistaken with .jpg and .tiff which were already supported)
- Quality options for all image formats

### Removed

- Quick Convert
  - Now replaced by the main "Convert Media" command
  - Since Convert Media now auto-selects the selected Finder files, no need for the Quick Convert action anymore
  - The main "Convert Media" command is just as fast as was "Quick Convert". If you don't know what quality setting to choose, defaults are good.

### Fixed

- Converting from and to .heic now works from and to any formats.

### API Changes

- Rewrote nearly the whole extension
  - Centralised convert-media.ts tool
  - Centralised types in converter.ts
  - Rewrote the file handling logic in ConverterForm.tsx
  - Added quality handling logic for images
  - Many more. See pull request for more info.

## [Enhanced README and added new metadata images] - 2025-03-10

## [✨ AI Enhancements] - 2025-02-21

## [1.2.0] - 2024-12-27

### Added

- Added support for AVIF file format conversion.
- Added support for multiple file selection in Quick Convert command.

## [1.1.0] - 2024-12-24

### Added

- Add support for webm file format conversion

## [1.0.1] - 2024-12-13

### Fixed

- Fix HEIC file format conversion not working as expected.

### Changed

- Refactor image conversion to use the sips command.

## [1.0.0] - 2024-12-11

### Added

- Added support for HEIC file format conversion using the sips command.
- Fixed a bug where the Convert Media command would not work as expected.

## [0.2.0] - 2024-12-10

### Added

- Added a new **Quick Convert** command that allows users to select a file in Finder, choose the desired format from a list, and convert it instantly.
- Integrated Finder selection for seamless file conversion:
  - Automatically detects and pre-selects media files currently highlighted in Finder.
  - Supports batch processing for multiple files
  - Retains manual file selection as a fallback.

## [0.1.1] - 2024-11-15

### Changed

- Added improvements to the ffmpeg installation check.

## [0.1.0] - 2024-11-15

### Initial Release
