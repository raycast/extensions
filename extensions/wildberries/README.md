# Wildberries

Search Wildberries products, compare WB Wallet and regular prices, inspect specifications, price history, seller profiles, reviews, and Q&A, and view your read-only personal hub right from Raycast on Windows and macOS.

## Commands

- **Search Products** — Search the Wildberries catalog with sorting (Popular, Top Rated, Price Low/High, Newest, Biggest Savings), price range and rating/original/in-stock filters, WB Wallet vs. regular pricing, toggleable preview pane, pagination, and direct product URL or article ID lookup.
- **Inspect Product** — Look up any Wildberries product by URL or numeric article ID (supports optional argument, fallback text, and recently inspected public history). Displays specifications, available sizes and stock, price history, seller profile, customer reviews (with photo links and sorting), and product Q&A. Public CDN card specs, price history, seller profile, reviews, and Q&A work even without session cookies.
- **My Wildberries** — Strictly read-only personal hub for your Active Deliveries (with concealed pickup code and pickup point address copy), Purchase History, Shopping Cart totals, Favorites, and Account & Pickup Summary. No checkout, payment, or cart mutations are ever performed.
- **Session & Transport** — Zero-network local diagnostics for your encrypted Wildberries session cookies, `x_wbaas_token` and Bearer JWT expiration, active TLS transport tier (`wreq-js`, `impit`, `curl-impersonate`, or built-in Node `fetch`), anti-bot cooldown status, and cache management.

## Session Cookies & Multi-Browser Setup

Public product cards, price history, seller profiles, reviews, and Q&A work out of the box via Wildberries CDN and public endpoints. Live catalog search (`Search Products`) requires a fresh browser `x_wbaas_token` cookie, and `My Wildberries` requires a signed-in Wildberries session (`wbid-sdk-access-token` and `x_wbaas_token`).

1. Open [wildberries.ru](https://www.wildberries.ru/) in any desktop browser (Chrome, Edge, Brave, Arc, Opera, Vivaldi, Safari, Firefox, Zen, Floorp, LibreWolf, etc.) and sign in if you want to use **My Wildberries**.
2. Copy your `wildberries.ru` cookies in any supported format:
   - Raw `Cookie:` header from DevTools Network tab
   - `Copy as cURL` (bash or Windows `cmd` `^"` escaping)
   - Multi-line DevTools Request Headers
   - Cookie-Editor JSON array or JSON session bundle (`cookies`, optional `userAgent`, `proxy`, `geo`/`dest`)
   - Netscape `cookies.txt` or HAR export
3. Press **`Cmd+Shift+B`** (macOS) / **`Ctrl+Shift+B`** (Windows) on any command or run **Session & Transport** -> **Import Cookies from Clipboard** (or open **Update Session Cookies**).

You can also store cookies via the encrypted **Session Cookies** preference or point **Cookie File** to a local JSON/Netscape/HAR file. Cookie resolution follows this priority: saved **LocalStorage** sessions (from Clipboard Import or Session Manager) take precedence over **Session Cookies** unless your **Cookie File** was modified on disk more recently than the saved import (in which case the fresher **Cookie File** wins directly). When no saved LocalStorage session is present, **Session Cookies** takes precedence over **Cookie File** (and **Session & Transport** displays a reminder if it shadows your Cookie File).

## Optional TLS Fingerprint Helpers

Wildberries enforces browser TLS/HTTP2 fingerprinting (`WBAAS`). In **Auto** mode, the extension detects and uses the best locally installed transport without bundling native binaries:

1. **`wreq-js`** *(recommended)* — Install globally with `npm install -g wreq-js` (or set **TLS Module Path** to a directory containing `node_modules/wreq-js`).
2. **`impit`** — Install globally with `npm install -g impit` (or set **TLS Module Path**).
3. **`curl-impersonate`** — Install a `curl-impersonate` / `curl_ff*` / `curl_chrome*` binary on `PATH` (or set **curl-impersonate Path**).
4. **Built-in Node `fetch`** — Always available fallback for public CDN cards, reviews, Q&A, and seller profiles.

Set **TLS Browser Profile** to match the browser family you exported cookies from (Firefox or Chrome), and leave **Custom User-Agent** blank so the extension automatically matches the exact User-Agent signed inside `x_wbaas_token`.

## Preferences

| Preference | Type | Default | Description |
| --- | --- | --- | --- |
| **Session Cookies** | Password | — | Optional Wildberries cookies stored encrypted by Raycast. Leave empty to use **Session & Transport** storage or public CDN lookup. |
| **Cookie File** | File | — | Optional local JSON, HAR, or Netscape `cookies.txt` file containing `wildberries.ru` cookies. |
| **HTTP Transport** | Dropdown | `Auto` | Preferred HTTP transport tier: Auto (`wreq-js` -> `impit` -> `curl-impersonate` -> `fetch`), or pin a specific tier. |
| **TLS Browser Profile** | Dropdown | `Firefox` | Browser TLS fingerprint family (`Firefox` or `Chrome`) used for impersonated TLS profiles. |
| **TLS Module Path** | Text | Auto-detect | Optional folder containing `node_modules/wreq-js` or `node_modules/impit`. |
| **curl-impersonate Path** | Text | Auto-detect | Optional path to a `curl-impersonate` executable. |
| **HTTP/SOCKS Proxy URL** | Text | — | Optional proxy URL used with `wreq-js`, `impit`, or `curl-impersonate`. Credentials are always redacted from UI and errors. |
| **Custom User-Agent** | Text | Auto-matched | Optional override User-Agent. Leave empty to auto-match the User-Agent signed inside `x_wbaas_token`. |
| **Delivery Region Dest ID** | Text | `-1257786` | Optional numeric Wildberries delivery destination ID (default Moscow) for local prices and delivery estimates. |
| **Preview Pane** | Checkbox | Enabled | Show the right-hand product preview pane by default in **Search Products**. |

## Keyboard Shortcuts

| Action | macOS | Windows |
| --- | --- | --- |
| Copy Product URL / Primary Link | `Cmd+Shift+C` | `Ctrl+Shift+C` |
| Copy Article ID | `Cmd+Shift+I` | `Ctrl+Shift+I` |
| Import Cookies from Clipboard | `Cmd+Shift+B` | `Ctrl+Shift+B` |
| Filter by Price & Rating (Search) | `Cmd+Shift+F` | `Ctrl+Shift+F` |
| Clear Active Filters (Search) | `Cmd+Shift+X` | `Ctrl+Shift+X` |
| Toggle Preview / Detail Pane | `Cmd+Shift+D` | `Ctrl+Shift+D` |
| View Reviews / Verify Live Session | `Cmd+Shift+V` | `Ctrl+Shift+V` |
| View Product Questions | `Cmd+Shift+Q` | `Ctrl+Shift+Q` |
| Inspect Seller Profile | `Cmd+Shift+S` | `Ctrl+Shift+S` |
| Copy Pickup Code (Concealed, Deliveries) | `Cmd+Shift+E` | `Ctrl+Shift+E` |
| Copy Pickup Point Address (Concealed, Deliveries) | `Cmd+Shift+A` | `Ctrl+Shift+A` |
| Refresh Current View | `Cmd+R` | `Ctrl+R` |

## Privacy, Security & Limitations

- **Encrypted Credential Storage**: Session cookies, rotated cookie overlays, and Bearer tokens are stored exclusively in Raycast's encrypted `LocalStorage` or `password` preferences — never in plaintext `Cache` and never passed via CLI arguments (all helper subprocess payloads use `stdin`).
- **No Browser Database Scraping**: The extension never reads browser SQLite databases or profiles behind the scenes; you explicitly paste or select your cookies.
- **No Anti-Bot Bypass**: The extension never solves CAPTCHAs or computes anti-bot challenge tokens. When Wildberries returns a WBAAS/498 challenge, a local cooldown activates automatically and clears as soon as you import refreshed cookies from your browser.
- **Read-Only Personal Hub**: **My Wildberries** never places orders, modifies your cart or favorites, or initiates payments. Sensitive clipboard copies (pickup codes and delivery addresses) use Raycast's concealed copy mode.
- **Storefront Language**: All extension UI, labels, and notices are in US English; live Wildberries catalog titles, specifications, reviews, and delivery statuses are displayed faithfully as returned by Wildberries (typically in Russian).
