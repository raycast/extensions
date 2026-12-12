# FFmpeg Changelog

## [Audio Tools and Faster File Switching] - {PR_MERGE_DATE}

- Add Measure Loudness: integrated loudness, loudness range, true peak and sample peak (EBU R128). Results also show in the file details and in Copy File Info.
- Add Normalize to LUFS…: loudness normalization to a custom LUFS target and true-peak ceiling. Uses plain gain when the peaks allow it; otherwise stops and explains, or uses a two-pass limiter if chosen.
- Add Normalize to dB…: peak normalization to a custom sample-peak or true-peak target with plain gain.
- Add Trim Silence…: removes silence at the start and/or end below a custom threshold, with optional padding.
- Audio actions write a new file next to the original in the same format (codec, bit depth, sample rate), keeping metadata and cover art; they never overwrite. Progress shows in a toast with Cancel.
- Audio files show a waveform or spectrogram preview (Display Setting → Audio Preview).
- Actions are now filtered by file type: rotate and VideoLoop only show for video files. "Copy Video Info" is now "Copy File Info".
- Update to Raycast API 2.
- Switching rows and opening the Action Panel no longer freeze while file info loads: ffmpeg/ffprobe now run in the background instead of blocking the extension.
- The list stays on screen while a file's info loads; only the detail panel shows loading.
- Uses one ffprobe run per file (instead of ffmpeg twice plus ffprobe) and keeps the result until the file changes.
- A newer selection cancels the previous file's work; quickly scrolling past rows no longer starts a probe for each one.
- Video frame previews are only made for files with a real video stream (embedded cover art doesn't count), and failed previews aren't retried.
- Preview cache no longer hashes the whole file with `md5`.
- Rotate and VideoLoop report an error when FFmpeg fails instead of "finished", and handle file names with apostrophes.

## [Security Fix] - 2026-03-17

- Bump lodash/lodash-es to fix prototype pollution vulnerability (CVE-2025-13465)

## [Updates] - 2025-12-08

- Update dependencies to latest versions.
- Fix linting errors.
- Add AI tools to get help (so you can create a command yourself) and list a variety of things (formats, codecs, etc.)
- Update fileDetail component to use proper React formatting.

## [✨ AI Enhancements] - 2025-02-21

## [Added conversion option and percentage progress] - 2023-10-17

- I added a new video file conversion option, called VideoLoop Converter. This uses FFMPEG to create a h.264 .mp4 file without sound, at a bitrate of 4000kbps. This is intended to be used as a replacement for GIFs on certain websites.
- Changed the progress view so that the feedback is in percentage, rather than a float between 0 and 1.
- Fixed an issue that prevented processing (rotation/conversion) of files that has spaces in the path.
- Changed version number to 1.1.0, from 1.0.0

## [Add support for MKV files] - 2023-09-09

- Improve ffprobe command to support MKV files.
- Cleanup ffprobe output processing logic.
- Add more error handling for video file information retrieval.

## [Initial Version] - 2023-09-03

-  Add basic video file information retrieval functionality.
-  Add capability to display video preview images.
-  Add functionality to copy file information to the clipboard.
-  Add enhanced file type filtering accuracy by searching audio and video streams.