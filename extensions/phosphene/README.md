# Phosphene for Raycast

Generate offline AI video with synchronized sound, **Ideogram 4.6** typography & photo edits, **Ming-Image 0.2** transparent RGBA stills, **P-H3-Image** posters, **FLUX 3 Klein** pictures, **Qwen3-TTS** spoken WAV lines, and **ACE Music V1.5** / **YuE2** songs locally on your Apple Silicon Mac with [Phosphene](https://phosphene.video/).

Nothing is uploaded to the cloud. No API keys, no credit subscriptions, and no NVIDIA GPU required. Requires the Phosphene app (or Phosphene in Pinokio) running locally on your Mac; every command connects directly over `127.0.0.1` to your local Phosphene Studio.

## Free vs Pro

- **Free & MIT Open Source:** The Phosphene Mac app is **free and MIT open source**, with no account and no cloud credits required.
- **What Free Includes:** Every local generation engine and creative workflow offline on Apple Silicon (`8 GB` to `512 GB` unified memory) — **LTX-2.5** video with synchronized sound, **Hailuo H3** dialogue & lip-sync, **Ming-Image 0.2 Design**, **FLUX 3**, **P-H3-Image**, **Ideogram 4.6**, multilingual speech, full songs, **Storyboard**, and the built-in non-linear **Editor**.
- **Optional Phosphene Pro:** **Phosphene Pro** is an optional paid plan that funds open-source development and adds hardware MLX speed-ups on 16 GB+ Macs, H3 References, Re-voice, Smart Captions, and iPhone Remote. Compare tiers at [Phosphene Pro pricing](https://phosphene.video/pricing/).

## Commands

- **Make Image**: Queue or wait for an offline still image using **Ideogram 4.6 Dev** (Standard 1 MP on 8 GB+ Macs, High 2 MP on 16 GB+, Ultra 4K on 24 GB+, optional 8-step Quick Draft, local Magic Prompt, and 1 to 4 reference images), **Ming-Image 0.2 Design** (transparent RGBA PNG), **P-H3-Image** (MiniMax H3 typography & design), **FLUX 3 Klein**, or **FLUX.2 [klein]**, then reveal the file in Finder or open it immediately.
- **Make Video**: Queue an offline text-to-video or image-to-video clip with synchronized sound using **LTX-2.5** (from 8 GB unified memory) or **MiniMax Hailuo H3** (from 16 GB unified memory, where licensed).
- **Make Speech or Music**: Synthesize a local **Qwen3-TTS** WAV voice line or compose an offline vocal or instrumental track with **ACE Music V1.5** (18 GB+ Macs) or **YuE2** (16 GB+ Macs).
- **Render Jobs**: Monitor live progress (`%` and stage), queued items, and finished renders with **Open in Finder**, **Copy File**, **Stop Render**, and **Open Phosphene Studio** actions.

## Setup

1. Install **Phosphene** on an Apple Silicon Mac (M1 to M6, 8 GB to 512 GB unified memory):
   - **Signed & Apple-notarized Mac app (.dmg):** https://phosphene.video/download/
   - **Or via Homebrew:**
     ```bash
     brew install --cask mrbizarro/phosphene/phosphene
     ```
     *(Include the `mrbizarro/phosphene/` tap prefix; Homebrew core's unprefixed `phosphene` cask is an unrelated desktop wallpaper utility.)*
2. Open **Phosphene** once so the local MLX studio server starts and registers itself in `~/.phosphene/servers/`.
3. Launch any **Phosphene** command in Raycast. No manual port configuration is required (the extension auto-discovers both the native Mac app on ports `8930-8999` and Pinokio installs on port `8198`).
4. *(Optional)* If a model has its own license terms (for example **MiniMax Hailuo H3** or **ACE Music V1.5**), accept that model's license once inside Phosphene Studio before queuing it from Raycast.

## Preferences

- **Custom Studio URL** *(optional)*: Override automatic discovery with a local loopback URL (`127.0.0.1`, `localhost`, or `[::1]`, for example `http://127.0.0.1:8198`). Non-loopback hosts are rejected so prompts and media never leave your Mac.
- **Export Folder** *(optional)*: Copy finished files into a project or Desktop folder automatically when using *Wait for Render*.

## Links & Documentation

- **Phosphene Official Website:** https://phosphene.video/
- **Download Phosphene for Mac:** https://phosphene.video/download/
- **Phosphene Pro Pricing (Free vs Pro):** https://phosphene.video/pricing/
- **Agent Tools, CLI & Local HTTP / MCP Reference:** https://phosphene.video/docs/agent-tools/
- **Live 5,000+ Mac Apple Silicon MLX Benchmarks:** https://phosphene.video/benchmarks/
- **Source Repository (MIT):** https://github.com/mrbizarro/Phosphene
