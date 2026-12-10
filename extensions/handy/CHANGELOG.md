# Handy Changelog

## [Fix custom model selection] - {PR_MERGE_DATE}

### Fixed

- **Select Model** can now switch to custom models (`.bin` / `.gguf` files in Handy's `models` folder). The extension used the raw filename (`my-model.bin`) as the model name and id, but Handy shows it in the tray as `My Model` with id `my-model`. The tray click never matched, so the command always failed with a misleading Accessibility permission hint, and the Restart Handy fallback wrote an id Handy does not know.
- **Select Model** and **Select Language** now say why a live switch failed, instead of always blaming the Accessibility permission: Handy isn't running, the permission is missing, Handy's menu bar icon is hidden (macOS menu bar settings or `--no-tray`), the item isn't in Handy's menu, or another error. Each message still offers Restart Handy.
- The permission message names the macOS 27 setting too: Accessibility was renamed to **Device control and data access**.

## [Add Select Microphone] - 2026-12-07

### Added

- **Select Microphone** command to switch the audio input device Handy records from (for example headset vs. webcam microphone). It lists the available input devices plus "System Default" and writes Handy's `selected_microphone` setting. Handy only reads this setting at launch, so Handy is relaunched to apply it.

## [Fix live model & language selection] - 2026-09-01

### Fixed

- **Select Model** now actually switches the active model in the running Handy app, instead of only writing `settings_store.json` (which Handy only reads at launch, so the selection did nothing until a relaunch). The extension GUI-scripts Handy's tray model menu — the same path the in-app menu uses — so the model changes instantly with no restart. If Raycast lacks Accessibility permission, a "Restart Handy" toast offers the relaunch fallback. The store is updated only after Handy accepts the live switch (or after a successful restart), so a failed switch stays retryable.
- **Select Language** now uses the same live-switch path and persist-after-success ordering, falling back to a relaunch when GUI scripting isn't available.

### Changed

- Hardened `settings_store.json` reading/writing to tolerate a missing file or a missing `settings` key (defaults `selected_model` to empty and `selected_language` to `auto`).

## [Improve Linux/Vicinae compatibility] - 2026-08-04

### Changed

- Use platform-aware Handy data paths and platform-neutral Raycast file actions

## [Fix Model Discovery] - 2026-07-12

### Fixed

- **Select Model** now finds Handy's built-in models again. Since Handy adopted transcribe.cpp, models download through the HuggingFace hub cache (`~/.cache/huggingface/hub`) rather than `Application Support/com.pais.handy/models`, so the list always showed "No models downloaded". Model discovery now scans the HuggingFace cache (respecting `HF_HOME` / `HF_HUB_CACHE`), matches each downloaded GGUF against Handy's model catalog for names and language capabilities, and still surfaces custom models from the legacy directory.

### Added

- GGUF quantisation (e.g. `Q8_0`) is shown as a tag in the model list, so multiple downloaded quants of the same model are distinguishable.

## [1.1.0] - 2026-03-19

### Added

- **Select Language** — set the transcription language for the active model; the list is automatically filtered to languages supported by the selected model (e.g. 4 languages for Canary 180M Flash, 7 for SenseVoice), with an error shown for models that don't support language selection (Parakeet, Moonshine, GigaAM)

### Changed

- Updated screenshots

## [Initial Release] - 2026-03-19

### Added

- **Search Transcripts** — browse full transcription history with detail pane, copy to clipboard, toggle saved, delete, and reveal recording in Finder
- **Copy Last Transcript** — instantly copy the most recent transcription to clipboard
- **Toggle Recording** — toggle Handy's recording from Raycast
- **Add Dictionary Word** — quickly add a word to Handy's custom dictionary
- **Manage Dictionary** — view, add, and delete custom dictionary words
- **Select Model** — switch the active transcription model from downloaded models
- **Open Recordings Folder** — open the recordings directory in Finder
