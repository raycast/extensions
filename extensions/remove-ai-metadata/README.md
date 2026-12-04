# Remove AI Metadata for Raycast

Select one or more PNG, JPEG, or WebP images in Finder, open Raycast, and run **Remove AI Metadata**. The command saves each cleaned copy alongside its original, for example `portrait-clean.png`. If that name is taken, it tries `portrait-clean 2.png`. Images with no recognized AI fields are skipped.

The command runs locally and edits embedded metadata without re-encoding the image. It recognizes common Stable Diffusion, ComfyUI, InvokeAI, and NovelAI fields, standard IPTC AI fields, and embedded Content Credentials that declare generative AI use. For such credentials it removes the whole signed manifest store from the copy. Pixel-based watermarks fall outside its scope.

## Install from source

With Raycast for macOS and Node.js 22.22.2 or newer installed, run these commands from this folder.

```sh
npm ci
npm run dev
```

Once Raycast registers the command, press Ctrl+C to stop the development watcher. The command stays installed. The build bundles ExifTool and runs it with the system Perl.
