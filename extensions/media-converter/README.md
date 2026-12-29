<div align="center">
  <h1>Media Converter</h1>
  <p>Convert any media file with just a few keystrokes</p>
</div>

## Features

- Convert videos, images, and audio files with a simple interface
- Support for all popular media formats
- **Video → Animated GIF** with quality palette generation
- **Trim** videos and audio via Start / End fields in Convert Media, or use lossless **Trim** (`-c copy`, with optional in-place replacement via Trash / Recycle Bin) in **Edit Media**
- **Replace original file** — optional checkbox in Convert Media, Manage Presets, and Edit Media → Trim to move the original to Trash / Recycle Bin once processing succeeds
- **Video codec selection** for `.mp4` and `.mkv` (`H.264`, `H.265 / HEVC`, `AV1` via `libsvtav1`/`libaom-av1`, and hardware-detected NVIDIA NVENC)
- **Image metadata** — preserve supported tags, remove location information, or strip metadata. Choose separately whether to keep the original modification date.
- **Custom output folder** — save converted files anywhere (per-run or as a preference)
- **Before/After size comparison** in the success toast (e.g. "saved 42 MB (58%)")
- **Live progress %** and ETA for video and GIF conversions
- **Target file size** for video — enter an approximate MB limit and the extension calculates a two-pass bitrate
- **Persistent conversion queue** — add multiple conversions, reorder, cancel, retry, and recover jobs interrupted by Raycast closing
- **Media Doctor** — check for playback issues locally, with an optional full decode and technical details.
- **Editing tools** — resize/crop, change playback speed, extract audio, normalize loudness, burn subtitles, or remove subtitle streams
- **Media history** — browse conversions and merges; re-run conversions, open outputs, or copy FFmpeg commands
- **Presets** — built-in presets (Web WebP, Email MP4, Podcast MP3, Twitter GIF, …) plus save-your-own
- **Merge / concatenate** multiple video or audio files with automatic fast stream-copy or re-encode fallback
- Simple customization of the quality of the output file; precise control by enabling it in extension preferences
- Smart file naming to prevent conflicts
- Automatic FFmpeg installation and management
- Copy FFmpeg command to clipboard to inspect/learn/run it manually in terminal

## Supported Formats

| Media Type | Supported Input Formats                                                                                                                            | Supported Output Formats                 |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Video      | MOV, MP4, AVI, MKV, MPG, WEBM, TS, MPEG, VOB, M2TS, MTS, M4V, FLV, 3GP, ASF, WMV, RMVB, OGV, MXF, NUT, DV, GXF, RM, CDXL, WTV, M3U8, MPD, SEG, TXD | MP4, AVI, MKV, MOV, MPG, WEBM, **GIF**   |
| Image      | JPG, JPEG, PNG, WEBP, HEIC (macOS, or Windows/Linux with FFmpeg 7+), TIFF, TIF, AVIF, BMP, PCX, TGA, RAS, SGI, PPM, PGM, PBM, PNM, XBM, XPM, ICO, JP2, J2K, PCD, CIN, WBMP, XFACE   | JPG, PNG, WEBP, HEIC (macOS), TIFF, AVIF |
| Audio      | MP3, AAC, WAV, M4A, FLAC, AIF, AIFF, OGG, OGA, ALAC, WMA, OPUS, AMR, CAF, AU, SND, APE, DSF, DFF, MPC, WV, SPX, XA, RA                             | MP3, AAC, WAV, FLAC, M4A                 |

## Usage

### Convert Media

1. Open Raycast and search for "Convert Media"
2. Select files to convert (⌘ + click for multiple) OR select files in Finder before opening the extension
3. (Optional) Pick a **Preset**, adjust **Trim**, choose **Metadata** and **Preserve Original Modification Date**, or change the **Save to** folder
4. Choose your desired output format and quality settings (defaults are fine)
5. For supported video outputs, optionally enter a **Target Size** in MB
6. Press &#8984;↵ to start conversion, or use **Add to Conversion Queue** (⌘⇧↵)
7. After conversion, a toast shows the size savings (e.g. "saved 42 MB (58%)"). Press &#8984;O to open the new file.

Long-running conversions can be cancelled from the progress toast or with ⌘..

#### Converting video to GIF

Select any video file, pick `.gif` as the output format, then choose frame rate (10/15/24/30 fps), width, and whether the GIF should loop. The extension uses FFmpeg's `palettegen` + `paletteuse` pipeline for high-quality GIF output.

### Merge Media

1. Search for "Merge Media" in Raycast
2. Select 2+ video files OR 2+ audio files (all must be the same type)
3. Pick an output format and filename
4. Turn on "Always re-encode" if your inputs have different codecs/resolutions; otherwise the extension tries fast stream-copy first.

### Media Doctor

Open **Media Doctor** (formerly **Inspect Media**) with files selected in Finder, or choose files in the command. The quick check reads file information and suggests next steps. It does not verify the whole file.

Choose **Run Full Check** to decode audio and video tracks locally without saving a copy. You can stop it at any time. A pass means FFmpeg could decode the media, not that every device can play it. Press **⌘ I** for technical details, including codecs, duration, dimensions and metadata. **Open in Convert Media** lets you review settings before creating a copy.

### Conversion Queue

Use **Add to Conversion Queue** from Convert Media, then keep the **Conversion Queue** command open while jobs run. Jobs are stored between launches and run one at a time. You can reorder pending jobs, cancel the active job, retry failed/cancelled/interrupted jobs, open completed outputs, and clear finished entries.

Raycast extensions cannot run as permanent background daemons. If Raycast or the extension process stops, the active job is marked interrupted the next time the queue opens and can be retried; pending jobs remain queued.

### Edit Media

Open **Edit Media**, choose one file, and select an operation:

- Trim a video or audio file losslessly (`-c copy`), optionally replacing the original file in place
- Resize and/or crop an image or video
- Change audio or video playback speed from 0.25× to 40×. For video, optionally choose 24, 30, or 60 fps and remove audio in the same edit
- Change video frame rate to 24, 30, or 60 fps, keeping audio unless removal is selected
- Remove audio to create a silent MP4 video at its original speed
- Extract an audio stream as MP3, M4A, WAV, or FLAC
- Normalize loudness to a chosen LUFS target
- Burn an external subtitle file into video
- Remove embedded subtitle streams

### View Conversion History

- Open "View Conversion History" to see your recent conversions grouped by day.
- For each entry: Open the file, show in Finder, re-run with the exact same settings (great after re-saving a source file), copy the FFmpeg command, or remove from history.
- Conversion, merge, and edit results are recorded in history.

### Manage Presets

- "Manage Presets" lets you browse built-in presets (WebP 80, Podcast MP3, Twitter GIF, etc.) and create/edit/delete your own.
- Built-in presets can be duplicated to "My Presets" and then customized.
- From the Convert Media form, use "Save Settings as Preset…" (⌘S) to capture the current format, quality, trim, metadata and output folder as a reusable preset.

### Preferences

You can also set defaults in extension preferences:

- **Default Image Output Format**: default output format for image conversions.
- **Default JPG Quality**: default JPG quality (`0` to `100`, step `5`).
- **Default WEBP Quality**: default WEBP quality (`Lossless (when supported)` or `0` to `100`, step `5`).
- **Default PNG Variant**: default PNG variant (`PNG-24` or `PNG-8`).
- **Default HEIC Quality (macOS only)**: default HEIC quality (`0` to `100`, step `5`).
- **Default TIFF Compression**: default TIFF compression (`Deflate` or `LZW`).
- **Default AVIF Quality**: default AVIF quality (`0` to `100`, step `5`).
- **Default Audio Output Format**: default output format for audio conversions.
- **Default Audio Quality Preset**: preset used in simple mode (`lowest`, `low`, `medium`, `high`, `highest`).
- **Default Video Output Format**: default output format for video conversions.
- **Default Video Codec (MP4 / MKV)**: default video codec for `.mp4` and `.mkv` outputs (`Format Default`, `H.264`, `H.265 / HEVC`, `AV1 (CPU)`, and NVIDIA NVENC variants).
- **Default Video Quality Preset**: preset used in simple mode (`lowest`, `low`, `medium`, `high`, `highest`).
- **Default GIF FPS**: default frame rate for video → GIF conversions (`10`, `15`, `24`, `30`).
- **Default GIF Width**: default output width for GIFs (`original`, `480`, `720`, `1080`).
- **Default Output Location**: `Same folder as input` or `Custom folder` (see next).
- **Custom Output Folder**: absolute path used when `Default Output Location` is set to `Custom folder`.
- **Preserve Original Modification Date**: enabled by default. Each output can keep its own source file’s date, even when you remove embedded metadata. Turn this off if the file date is sensitive.
- **Image Metadata**: choose a default or inherit **Strip Metadata By Default**. Change it per conversion or save it in a preset.
  - **Preserve** keeps what the format and installed tools support. Install ExifTool for more complete transfers between formats.
  - **Remove Location** requires ExifTool. It rebuilds common camera, capture, and copyright tags and checks the output for location tags. Other fields may be lost. This does not redact visible locations, filenames, or text in descriptions.
  - **Remove All** removes embedded tags, not filesystem dates. The ICC color profile is retained where supported for accurate colors. HEIC output requires ExifTool for this option.
- **Strip Metadata By Default** also applies to audio and video conversions. Check the destination and metadata settings in the AI confirmation before approving a conversion.

You can still override all values in the Convert Media form every time you run a conversion.

### ✨ Ask Media Converter

1. Get started by typing @ in Raycast AI
2. Example prompts:
   - Convert the last mp3 file in @finder downloads to wav
   - Convert all png files on my @finder desktop to webp
   - Convert my last screen recording in @finder downloads to webm
   - Convert the heic photos in @finder desktop to png
   - Turn my last video in @finder downloads into a 15fps 720px looping gif
   - Trim the first 3 seconds off my last mp4 and save to Desktop
   - Merge the three mp3s on my @finder desktop into one file called interview.mp3
   - Compress my last mp4 without metadata

### Advanced usage

#### Specify Local FFmpeg Path

Already have FFmpeg on your system but the extension didn't automatically detect it? Open the extension preferences and set the path to your FFmpeg executable.

#### More Conversion Settings (Advanced)

By default, audio and video formats will only propose 5 quality levels. Want more granular control, like encoding method, bitrate, bit depth, etc?
Open the extension preferences and turn on "More Conversion Settings (Advanced)".

### Requirements

- FFmpeg:
  - If no FFmpeg is detected, open **Convert Media** to configure or download it.
  - If FFmpeg is already installed (and auto-detected) and is of version 6.0+, that will be used
  - If detection fails, set **Custom FFmpeg Path** to your local FFmpeg executable.

### Optional tools

- **ExifTool**: on macOS, run `brew install exiftool`. On Windows, install [ExifTool](https://exiftool.org/) and set **Custom ExifTool Path** to the executable if it isn't on PATH. No file is exported if Remove Location cannot run.
- **Subtitles**: burning captions requires the FFmpeg subtitles filter (libass). On macOS, install `brew install ffmpeg-full` and set **Custom FFmpeg Path** to the executable under `$(brew --prefix ffmpeg-full)/bin/ffmpeg`. Removing existing subtitle tracks does not need this filter.
- **WebP**: when FFmpeg lacks libwebp, macOS can use Homebrew’s `cwebp` for PNG and JPEG inputs (`brew install webp`).

### For Contributors

Image preference definitions are maintained in `src/config/image-preferences.json` and synced into `package.json`.

- Run `npm run generate:image-preferences` to write image preference entries into `package.json`.
- Run `npm run check:image-preferences` to verify `package.json` is in sync with `src/config/image-preferences.json`.

## License

MIT License

## Author

Created by [@leandro.maia](https://raycast.com/leandro.maia)
