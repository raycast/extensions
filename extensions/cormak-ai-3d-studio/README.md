# Cormak AI 3D Studio

Generate textured 3D models without leaving Raycast. Turn one image, two to four views of the same object, or a written description into a private, downloadable GLB. Use the resulting 3D asset in Blender or with a glTF-compatible importer in Unity or Unreal Engine.

Installation is free. Cloud generation requires a Cormak account and verified purchased AI credits. Cormak shows the maximum cost before you confirm, settles the charge from the generation receipt, and releases unused credits. Opening the extension, checking your balance, and downloading an existing model do not use credits.

## Commands

- **Image to 3D** accepts an image file, an image file copied from Finder, or a direct public HTTPS image link.
- **Multi-View to 3D** accepts a front photo and up to three back or side views. Use distinct photos of the same object.
- **Text to 3D** accepts a description up to 800 characters. Include the object’s shape and material for a more specific result.
- **My 3D Models** shows progress, job dates, charges, model previews when available, and private GLB downloads. Use **Open in Cormak** to view the same job in a browser.
- **Credits & Balance** shows your balance and generation charges, opens Cormak Billing, and lets you sign out. Use **Refresh** after buying credits.

## Connect and generate

1. Open a Cormak command in Raycast on macOS.
2. Select **Sign In to Cormak** or **Create Cormak Account** and approve the connection in your browser. Return to Raycast after the browser prompts you.
3. Select a preset and your inputs. Use PNG, JPEG, or WebP files up to 2.25 MB each. **Review Price** displays your input previews and the maximum charge.
4. Select **Generate 3D Model**. You can close Raycast while the job runs, then return to **My 3D Models** and select **Download Model** to save the GLB to Downloads.

See the [integration guide](https://cormak.app/integrations/raycast) and [Cormak Privacy Policy](https://cormak.app/privacy).

## Frequently asked questions

**Can I share a download link?** Use **Copy Download Link**. The link expires after five minutes and grants access to anyone who has it during that time. Sign in to Cormak to obtain another link later.

**Can I use a URL that needs cookies, a login, or redirects?** Choose a local file for those images. URL import connects from Raycast to a direct, public HTTPS image host and sends the resulting image bytes to Cormak. The extension does not forward the source URL or website credentials to Cormak.

**What data is processed?** Cormak receives the images and descriptions you submit and uses its cloud 3D provider to generate your model. The extension stores OAuth tokens using Raycast’s native OAuth storage. Cormak stores job and payment records. Source attribution uses campaign links and account records. The extension has no separate marketing telemetry.

**Which output formats are available?** GLB. For another format, import the model into a compatible 3D editor and convert it there.

**What if a job fails?** Check **My 3D Models** for its final status. A technical failure releases eligible reserved credits. If Raycast lost the response when starting the job, use **Retry Same Request** or check history before starting a new job.

## Local development

Use Node.js 24 and Raycast on macOS. From this directory run:

```sh
npm ci
npm run typecheck
npm test
npm run lint
npm run build
npm run dev
```

The client connects to Cormak’s Raycast API. Generation presets must be enabled by Cormak before they are available in the extension.
