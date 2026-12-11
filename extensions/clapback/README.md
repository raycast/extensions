# Clapback for Raycast

Memes that reply to whatever is on your screen, from the same Worker the iPhone keyboard uses.

- **Make Meme from Screenshot**: select part of the screen, get 8 memes that reply to it.
- **Make Meme from Clipboard**: the same for the image on the clipboard (e.g. a screenshot copied with ⌃⇧⌘4).

- **Set License Key** / **Manage Subscription**: unlock unlimited memes, or cancel and see receipts.

**Free:** 5 meme batches (one screenshot's 8 memes, or one More / Rewrite, is one batch). **Clapback for Raycast:**
$9.99/month for unlimited memes on up to 3 Macs, paid on the web through Stripe. After paying, the thanks page shows a
license key with an **Open in Raycast** button.

In the grid: **↵** copies a meme, **⌘↵** pastes it into the app you were in, **⌘M** gets more templates,
and typing a nudge in the search bar (“meaner”, “about Dan being late”) then **⌘R** rewrites the jokes.
**⌘S** saves to Downloads.

## How it works

1. The picture's words are read on this Mac with Apple Vision (`assets/ocr.js` via `osascript`, fast mode like the
   iPhone app) and sent as `chat_text`, so the Worker can search its template library, trending ones included, for
   templates that fit the chat.
2. The picture is shrunk to 1280px with `sips` and sent to the Worker's `POST /analyze` (templates + captions).
3. `POST /render` (`worker/src/render.ts`) draws the captions in Cloudflare Browser Rendering and returns JPEGs.
4. They're saved in the extension's support folder and shown in a grid.

## Privacy

Screenshots are sent to Clapback's server (clapback.meme) to pick templates and write captions, and kept for 14 days so
we can see how the app is doing; their text is read on your Mac first. See https://clapback.meme/privacy.

## Setup

```bash
cd raycast && npm install && npm run dev
```

`npm run dev` loads the extension into Raycast. It works with no setup (the free batches, then a license). The
**Developer Key** preference is for Clapback's developer only: set to the Worker's `APP_SHARED_SECRET`, it skips the
limits and calls `/analyze` and `/render` directly. Make Meme from Screenshot needs Screen Recording access for Raycast
(System Settings → Privacy & Security). Assign hotkeys in Raycast's settings.

Preferences mirror the app's settings: caption font (Auto / Impact / TikTok), layout (on the picture or a caption
bar), and whether to add the clapback.meme credit.

## Selling it (Stripe Managed Payments)

The Worker's `/raycast/*` routes (`worker/src/raycast.ts`) count free batches and check license keys. To open sales:

1. In Stripe, enable Managed Payments and create a product "Clapback for Raycast" with tax code `txcd_10103000`
   (SaaS, personal use) and a $9.99/month price. Put the price id in `worker/wrangler.toml` as `STRIPE_PRICE_ID`.
2. `npx wrangler secret put STRIPE_SECRET_KEY` (from the worker folder).
3. Add a webhook endpoint `https://clapback.meme/raycast/stripe` on API version `2025-03-31.basil` or later, for
   `checkout.session.completed`, `customer.subscription.updated` and `customer.subscription.deleted`, then
   `npx wrangler secret put STRIPE_WEBHOOK_SECRET` with its signing secret.
4. Turn on the customer portal (Billing → Customer portal) so Manage Subscription can cancel.

Until then the free batches work and the upgrade page says subscriptions open soon.
