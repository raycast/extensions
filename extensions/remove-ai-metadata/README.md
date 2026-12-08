# AI Metadata Remover

Remove the AI generation metadata that image tools embed in their files, such as prompts, seeds, model names, and whole ComfyUI workflows, before you share an image.

## Usage

1. Select one or more PNG, JPEG, or WebP images in Finder.
2. Open Raycast and run **Remove AI Metadata**.

Each cleaned image is saved next to its original as `photo-clean.png`. If that name is taken, it becomes `photo-clean 2.png`, and so on. Originals are never changed. Images with no recognized AI metadata are skipped.

## What it removes

- Stable Diffusion (AUTOMATIC1111) generation parameters and EXIF comments that hold generation settings
- ComfyUI prompts and workflows, InvokeAI metadata, and NovelAI fields
- `Software` and `CreatorTool` values that name a known AI generator
- IPTC AI fields, such as AI System Used, AI Prompt Information, and an AI digital source type
- Embedded C2PA Content Credentials, but only when they declare generative AI use

Other metadata is kept, including camera EXIF, color profile, and orientation. Only the metadata is edited. The image data is never re-encoded, so the pixels stay identical. Watermarks embedded in the pixels themselves are out of scope.

## ExifTool

The extension edits metadata with [ExifTool](https://exiftool.org) by Phil Harvey and runs it with macOS's built-in Perl. The first time you run the command, it downloads ExifTool 13.65.0 (about 6 MB) from the npm registry ([`exiftool-vendored.pl`](https://www.npmjs.com/package/exiftool-vendored.pl)). It then checks the download against a pinned SHA-512 hash and stores it in the extension's support folder. After that, everything runs locally and no image data ever leaves your Mac.
