# Crossly for Raycast

A [Raycast](https://raycast.com) extension for [Crossly](https://crossly.net), the multi-marketplace crossposting
platform for resellers. List once, sell on eBay, Poshmark, Mercari, Depop and more, and look up a listing, check
today's sales or answer an offer without opening a browser tab.

Crossly is freemium and this extension needs a Crossly account. The Free plan covers 25 new inventory items and 50
crossposts per month (publishing one listing to three marketplaces is three crossposts); paid plans raise those
limits. See [billing and plans](https://crossly.net/guides/billing-and-plans).

## Commands

| Command | What it does |
| --- | --- |
| **Search Listings** | Search as you type by title, brand, SKU, barcode or a pasted marketplace URL. Filter by status (active, draft, sold, paused, archived). The detail pane shows the photo, price, SKU and every marketplace the listing is on, with links. Actions: open in Crossly, open on a marketplace, copy link / SKU / title, crosspost to more marketplaces, delist everywhere or from one marketplace. |
| **Search Inventory** | Your inventory items with available and on-hand quantity, unit cost, storage location and labels. Open in Crossly, copy SKU, title or location. |
| **Create Listing** | Title, price, description, condition, brand, size, quantity, SKU and photo URLs, then pick marketplaces from the ones you've connected. Crossly creates the listing and crossposts it; the toast links straight to it. |
| **Recent Sales** | Today, the last 7 days or the last 30 days. Revenue, fees and net profit totals in the section header, then every sale with its marketplace and profit. |
| **Offers** | Buyer offers on your Crossly marketplace listings, bundles included. Accept, counter or decline. |
| **Today's Sales** | Menu bar: today's net profit, refreshed every 10 minutes, with your latest sales one click away. macOS only (Raycast shows menu bar commands on macOS). |

All commands except Today's Sales work on macOS and Windows.

### Shortcuts

| Shortcut (macOS / Windows) | Action |
| --- | --- |
| ⌘⇧C / Ctrl+Shift+C | Copy Crossly Link (Search Listings, Search Inventory) |
| ⌘⌥C / Ctrl+Alt+C | Copy SKU (Search Listings, Search Inventory) |
| ⌘⇧L / Ctrl+Shift+L | Copy the marketplace link (Search Listings) |
| ⌘D / Ctrl+D | Show or hide details (Search Inventory) |
| ⌘N / Ctrl+N | Crosspost to more marketplaces (Search Listings) |
| ⌃X / Ctrl+D | Delist everywhere (Search Listings) |
| ⌘R / Ctrl+R | Refresh |

## Setup

**Requires a Crossly account.** [Create one at crossly.net](https://crossly.net/register) and connect the marketplaces you sell
on. The extension signs in with a Crossly **Personal Access Token**.

1. On [crossly.net](https://crossly.net) open **Settings → API & developers → Personal Access Tokens** and click
   **New Token**.
2. Pick the **live** environment and tick these scopes:

   | Scope | Used by |
   | --- | --- |
   | `listings:read` | Search Listings, Recent Sales (item titles) |
   | `listings:write` | Create Listing, crosspost and delist |
   | `inventory:read` | Search Inventory |
   | `sales:read` | Recent Sales, Today's Sales |
   | `inbox:read`, `inbox:write` | Offers (view, then accept / counter / decline) |
   | `accounts:read` | Marketplace names and the marketplace picker |

   Leave out the write scopes if you only want to look things up; the read-only commands keep working.
3. Copy the token (it starts with `crossly_pat_` and is shown only once).
4. Run any Crossly command in Raycast and paste the token when asked.

If the token is revoked or expires, the commands say so and offer to open the extension preferences.

### Preferences

| Preference | |
| --- | --- |
| Personal Access Token | Required. Stored by Raycast in its encrypted preferences. |
| Crossly URL | Optional. Defaults to `https://crossly.net`. Must be `https://`; plain `http://` is refused (your token would travel unencrypted) except for `localhost`. |

## How it talks to Crossly

Everything goes through Crossly's public API (`https://crossly.net/api/v1`, [docs](https://crossly.net/docs)) with
`Authorization: Bearer <token>`. Nothing is sent anywhere else.

| Command | Endpoints |
| --- | --- |
| Search Listings | `GET /v1/listings` (browse, paged), `GET /v1/search?types=listings` (typing), `GET /v1/listings/{id}` (detail), `DELETE /v1/listings/{id}?platformListingIds=` (delist), `POST /v1/listings/bulk-crosspost` (crosspost) |
| Search Inventory | `GET /v1/inventory?search=&status=` (paged) |
| Create Listing | `GET /v1/accounts`, `GET /v1/connections` (marketplace picker), `POST /v1/listings` |
| Recent Sales, Today's Sales | `GET /v1/sales` (paged until the period start), `GET /v1/listings/{id}` (item titles) |
| Offers | `GET /v1/offers?status=`, `POST /v1/offers/{id}/respond` |
| All | `GET /v1/platforms` (marketplace display names) |

Writes send an `Idempotency-Key` that stays the same when you retry an unchanged submission, so a retry after a lost
connection never posts, crossposts or delists twice. Destructive actions (delist, decline) ask for confirmation
first.

Net profit is computed the way Crossly computes it: sale price − marketplace fee − shipping you paid − cost of goods.
Cancelled and refunded sales are listed separately and left out of the totals. Totals are never added up across
currencies.
