# Bulk Image Upscaler for Raycast

Inspect images from Finder on macOS or File Explorer on Windows for **4K**, **8K**, or **300 DPI print** scale factors — and batch upscale JPG, PNG, and WebP files with AI right from Raycast using [Bulk Image Upscaler](https://www.bulkimageupscaler.com/).

## Commands

### 1. Plan 4K / 8K Resolution (Offline — No API Key Required)
Select one or more JPG, PNG, or WebP images (or a folder) in Finder or File Explorer and run **Plan 4K / 8K Resolution**:
- Reads real image headers locally without uploading files or requiring an API key.
- Switch targets between **4K (3840 px)**, **8K (7680 px)**, and **Print 16×20 @ 300 DPI (6000 px)**.
- Recommends the smallest clean scale factor that respects each mode's output megapixel cap.
- Jump directly to **Batch Upscale Images** with your selected files, mode, and recommended scale prefilled, or open the [online resolution scaler](https://www.bulkimageupscaler.com/resolution-scaler) / [4K image upscaler](https://www.bulkimageupscaler.com/4k-image-upscaler) in your browser.

### 2. Batch Upscale Images (Account & Personal API Key)
- Pre-populates files from Finder or File Explorer, or lets you pick multiple images in the form.
- **Preview Credit Quote** checks exact credit cost and estimated output dimensions before charging.
- **Run Batch Upscale** uploads the batch, saves results to a local subfolder (default: `upscaled/`), and shows per-image status with one-click file manager and folder actions.

### 3. View AI Upscaling Modes (Offline — No API Key Required)
Browse all active modes, scale selection policies, output megapixel caps, and credit hints directly in Raycast, and launch **Batch Upscale Images** pre-configured with any mode.

## Active Modes

| Mode | Tier | Scales | Max Output | Credits | Best For |
| --- | --- | --- | --- | --- | --- |
| `standard` | Core | 2x–8x (default 2x) | 128 MP | 1+ cr | General-purpose image upscaling |
| `crisp` | Core | Auto (no scale) | Auto | 1 cr | Sharp and faithful image enhancement |
| `seedvr2` | Core | Auto (no scale) | Auto | 1 cr | One-step restoration for blurry, compressed, or noisy images |
| `portrait` | Core | 2x–16x (default 2x) | 55 MP | 5+ cr | Portrait-oriented enhancement |
| `high_scale` | Specialized | 2x, 4x, 6x (default 4x) | 512 MP | 5+ cr | Print, 8K, and versatile high-fidelity upscaling |
| `creative` | Specialized | 2x, 4x, 8x, 16x (default 2x) | 64 MP | 3 cr/MP | AI art and creative texture enhancement |

## Getting a Personal API Key

Offline planning (`Plan 4K / 8K Resolution`) and mode browsing (`View AI Upscaling Modes`) work out of the box without any configuration.

To run cloud **Batch Upscale Images**:
1. Create an account on [Bulk Image Upscaler](https://www.bulkimageupscaler.com/) (new accounts receive 10 free credits).
2. Open your [Dashboard](https://www.bulkimageupscaler.com/dashboard) and create a Personal API Key (`biu_live_...`).
3. Paste the key into the extension's **Personal API Key** preference in Raycast.

API calls use your account's credit balance and plan batch limits. Review [credit plans & pricing](https://www.bulkimageupscaler.com/pricing) for monthly plans and permanent credit packs.
