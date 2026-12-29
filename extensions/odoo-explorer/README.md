# Odoo Explorer for Raycast

Search and open Odoo records, product variants and menus from Raycast across multiple Odoo instances. Fast, keyboard-first and **read-only** — no Odoo data is created, modified or deleted.

**Odoo licensing:** self-hosted Odoo Community is free. [Odoo Online](https://www.odoo.com/pricing) is a paid subscription after the trial, and external API access requires the Custom plan or higher — see [Odoo pricing](https://www.odoo.com/pricing).

![Search Odoo](media/Search%20Odoo.png)

## Features

- **Cross-model search** — **Search Odoo** searches all enabled models in parallel (up to 5 results each) plus live Odoo menus. With an empty query it lists shortcuts for every enabled model.
- **Product variants** — Results show variant attributes and codes; details include Size/Color/etc.; search matches names, references, barcodes and attribute values.
- **Contacts** — Details show related company and country; both are searchable, and related company appears in list rows when set.
- **Menu search** — Jump to any visible Odoo menu, save it as a Raycast Quicklink or copy its URL.
- **Multiple profiles** — Save several Odoo connections and switch from any command.
- **Automatic API detection** — Uses Odoo 19+ JSON-2 (`/json/2`) and falls back to legacy JSON-RPC (`/jsonrpc`).
- **Read-only** — calls only `search_read`, `name_search`, `fields_get`, `read`, `search_count` and `load_web_menus`.

![Search Contacts](media/Search%20Contacts.png)

![Search Products](media/Search%20Products.png)

## Setup

1. In Odoo, open your avatar → **Preferences** → **Account Security** → **API Keys** → **New** and create an API key.
2. In Raycast, open **Odoo Explorer Configuration → Manage Profiles** and add a profile with:
   - **Profile Name** — e.g. `Production`
   - **Odoo URL** — e.g. `https://mycompany.odoo.com` (`/odoo` and `/web` suffixes are normalized)
   - **Database**, **User Login** and **API Key**
3. Click **Test Connection** (⌘T / Ctrl+T) or save. The API mode is detected automatically.

![Odoo Explorer Configuration](media/Explorer%20Configuration.png)

## Commands and models

| Command                | Searches                                                 | Filters                                                                     |
| ---------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------- |
| Search Odoo            | All enabled models and menus                             | —                                                                           |
| Search Contacts        | `res.partner`                                            | All, Companies, Contacts, Customers, Vendors                                |
| Search Products        | `product.product`                                        | All, Goods, Services                                                        |
| Search Sale Orders     | `sale.order`                                             | All, Quotations, Confirmed, To Invoice, Canceled, Done                      |
| Search Invoices        | `account.move`                                           | All, Customer Invoices, Customer Credit Notes, Vendor Bills, Vendor Refunds |
| Search Purchase Orders | `purchase.order`                                         | All, RFQs, To Approve, Purchase Orders, Canceled, Done                      |
| Model Settings         | `crm.lead`, `project.task`, `helpdesk.ticket` (optional) | Leads/Opportunities/Won/Lost, Tasks, Tickets                                |

Enable CRM Leads, Project Tasks or Helpdesk Tickets in **Odoo Explorer Configuration → Model Settings** to include them in **Search Odoo**. Fields and filters are validated with Odoo `fields_get`, so unsupported filters are hidden automatically. Suggested aliases: `odoo`, `ct`, `pr`, `so`, `inv`, `po`.

![Odoo Explorer commands in Raycast Root Search](media/Odoo%20Explorer%20Root.png)

## Menu search and Quicklinks

![Search Menus](media/Search%20Menus.png)

![Save as Quicklink](media/Save%20as%20Quicklink.png)

## Preferences

- **Odoo API Mode** — Auto (default), JSON-2 (Odoo 19+) or Legacy JSON-RPC.
- **Maximum Results** — 25, 50 (default) or 100 records per search.
- **Allow HTTP for localhost (development only)** — plain HTTP only for `localhost`, `127.0.0.1` and `::1`.

![Odoo Explorer preferences and commands](media/Extension%20Configuration.png)

## Permissions and security

- **Network** — connects only to the configured Odoo URL. HTTPS is required for remote instances, redirects are never followed, and no telemetry, analytics or third-party services are used.
- **Odoo access** — read-only requests only; Odoo ACLs, record rules and multi-company rules apply to the profile's user.
- **Credentials and storage** — profiles are stored in Raycast `LocalStorage` (local encrypted database, extension-scoped); API keys are never logged, cached, placed in URLs or shown in errors. Non-secret metadata is cached via Raycast `Cache`.
- **Least privilege** — use a dedicated read-only Odoo user and a revocable API key. Deleting a profile clears its local data but does not revoke the key in Odoo.
- **Data handling** — no business records are persisted, and no background commands, AI tools or MCP servers are included.

## Compatibility

- **Odoo 19+** — JSON-2 (`/json/2`) preferred, legacy JSON-RPC fallback; full features.
- **Odoo 14–18** — legacy JSON-RPC (`/jsonrpc`); same features, validated via `fields_get`. Menu search is unavailable on Odoo 14.
- **Odoo Online** — JSON-2/legacy as available; external API access requires a Custom plan.
- **Platforms** — macOS and Windows (Raycast 2.x on Windows).

## Limitations and troubleshooting

- **Limitations** — read-only (no create/edit/confirm); no custom model browser; no multi-company selector (records from all accessible companies are shown); cross-model search requires 2+ characters.
- **Authentication Failed** — check login, API key and database name.
- **External API Not Available** — Odoo Online requires a Custom plan for external API access.
- **Access Denied / Not Found** — the app/model or record is not accessible to the Odoo user.
- **Connection Error / Insecure Connection / Redirect Blocked** — verify the instance URL, use HTTPS, and update to the final Odoo base URL.
