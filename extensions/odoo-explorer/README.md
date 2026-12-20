# Odoo Explorer for Raycast

Explore your Odoo workspace directly from Raycast. Instantly search sales orders, invoices, contacts, products, purchase orders, CRM leads, project tasks, helpdesk tickets, and application menus.

Switch between multiple Odoo instances, view record details, and open records in your browser — all through a fast, keyboard-first experience.

Designed for Odoo users, developers, consultants, and administrators who want quicker access to their business data.

Read-only: the extension never creates, modifies or deletes Odoo data.

![Search Odoo](media/Search%20Odoo.png)

## Features

- **Cross-model search** — type 2+ characters in **Search Odoo** to search all enabled models in parallel (up to 5 results per model). Results stream in per model and show matching Odoo menus too.
- **Menu search** — jump to any visible Odoo menu in sequence order. Save a menu as a Raycast Quicklink or copy its URL.
- **Direct commands** — Search Contacts, Products, Sale Orders, Invoices and Purchase Orders each have their own Raycast command, alias and hotkey.
- **Configurable models** — enable, disable and reorder models in **Odoo Explorer Configuration → Model Settings**. Optional models: CRM Leads, Project Tasks and Helpdesk Tickets.
- **Multiple instances** — save several Odoo profiles and switch between them from any command.
- **Automatic API detection** — uses Odoo 19+ JSON-2 (`/json/2`) and falls back to legacy JSON-RPC (`/jsonrpc`).
- **Search-focused details** — rows show only identifying fields and status; detail views show only identifying/search/status fields, with no amounts, prices or stock quantities.
- **Read-only** — only read methods are called: `search_read`, `name_search`, `fields_get`, `read`, `search_count`, `load_web_menus`.

### Menu search and Quicklinks

![Search Menus](media/Search%20Menus.png)

![Save as Quicklink](media/Save%20as%20Quicklink.png)

## Commands

| Command | Purpose |
| --- | --- |
| Search Odoo | Search all enabled models and Odoo menus; empty query shows shortcuts for Sale Orders, Invoices, Contacts, Products and Purchase Orders. |
| Search Contacts | Search `res.partner`. |
| Search Products | Search `product.product`. |
| Search Sale Orders | Search `sale.order`. |
| Search Invoices | Search `account.move`. |
| Search Purchase Orders | Search `purchase.order`. |
| Odoo Explorer Configuration | Manage Profiles, Model Settings and Extension Preferences. |

CRM Leads, Project Tasks and Helpdesk Tickets are available through **Search Odoo** when enabled in **Model Settings**.

### Aliases and hotkeys

Each command can have its own alias and hotkey in Raycast Root Search. Suggested aliases:

- `odoo` → Search Odoo
- `ct` → Search Contacts
- `pr` → Search Products
- `so` → Search Sale Orders
- `inv` → Search Invoices
- `po` → Search Purchase Orders

![Odoo Explorer commands in Raycast Root Search](media/Odoo%20Explorer%20Root.png)

### Configuration

Open **Odoo Explorer Configuration** to manage Odoo connections, model settings and extension preferences.

![Odoo Explorer Configuration](media/Explorer%20Configuration.png)

## Setup

1. In Odoo, open your avatar → **Preferences** → **Account Security** → **API Keys** → **New** and create an API key.
2. In Raycast, open **Odoo Explorer Configuration → Manage Profiles** and add a profile.
3. Enter:
   - **Profile Name** — e.g. `Production`
   - **Odoo URL** — e.g. `https://mycompany.odoo.com` (a trailing `/odoo` or `/web` is stripped automatically)
   - **Database** — the Odoo database name
   - **User Login** — your Odoo login/email
   - **API Key** — the key created in step 1
4. Click **Test Connection** (⌘T on macOS / Ctrl+T on Windows) or save the profile. The API mode is detected automatically.

HTTPS is required for remote Odoo instances. Plain HTTP is only allowed for loopback addresses (`localhost`, `127.0.0.1`, `::1`) when the **Allow HTTP for localhost (development only)** preference is enabled.

## Supported models

| Model | Command | Filters |
| --- | --- | --- |
| Sale Orders (`sale.order`) | Search Sale Orders | All, Quotations, Confirmed, To Invoice, Cancelled, Done (where supported) |
| Invoices (`account.move`) | Search Invoices | All, Customer Invoices, Customer Credit Notes, Vendor Bills, Vendor Refunds |
| Contacts (`res.partner`) | Search Contacts | All, Companies, Contacts, Customers, Vendors (where supported) |
| Products (`product.product`) | Search Products | All, Goods, Services |
| Purchase Orders (`purchase.order`) | Search Purchase Orders | All, RFQs, To Approve, Purchase Orders, Cancelled, Done (where supported) |
| CRM Leads (`crm.lead`) | Model Settings | All, Leads, Opportunities, Won, Lost |
| Project Tasks (`project.task`) | Model Settings | All, Open, In Progress, Done, Cancelled |
| Helpdesk Tickets (`helpdesk.ticket`) | Model Settings | All, Open, Closed |

![Search Contacts](media/Search%20Contacts.png)

![Search Products](media/Search%20Products.png)

Filters, fields and search fields are validated against Odoo `fields_get` metadata, so unsupported filters are hidden automatically. If the user can access multiple companies, company-scoped rows show the record's company name.

## Preferences

- **Odoo API Mode** — Auto (default), JSON-2 (Odoo 19+) or Legacy JSON-RPC.
- **Maximum Results** — 25, 50 (default) or 100 records per search.
- **Allow HTTP for localhost (development only)** — disabled by default; permits plain HTTP only for loopback addresses.

![Odoo Explorer preferences and commands](media/Extension%20Configuration.png)

## Permissions

- **Network:** connects only to the configured Odoo URL. HTTPS is enforced for remote instances and redirects are never followed. No telemetry, analytics, third-party services or external assets are used.
- **Odoo access:** read-only calls only (`search_read`, `name_search`, `fields_get`, `read`, `search_count`, `load_web_menus`). Odoo ACLs, record rules and multi-company rules apply to the profile's user.
- **Local storage:** profiles are stored in Raycast `LocalStorage` (Raycast's local encrypted database, extension-scoped); non-secret metadata is stored in Raycast `Cache`.
- **Background/AI:** no background commands, AI tools or MCP servers; clipboard actions run only on user action.

## Compatibility

| Environment | Transport | Notes |
| --- | --- | --- |
| Odoo 19+ | JSON-2 (`/json/2`) preferred; legacy JSON-RPC fallback | Full search, details, filters and menu search |
| Odoo 14–18 | Legacy JSON-RPC (`/jsonrpc`) | Same features; fields and filters validated via `fields_get` |
| Odoo 14 | Legacy JSON-RPC | Menu search unavailable; record search works |
| Odoo Online | JSON-2 / legacy as available | External API access requires a Custom plan |
| Platforms | macOS, Windows | Windows requires Raycast 2.x |

- Pasted Odoo browser URLs (`/odoo/...` and `/web#...`) are normalized to the deployment base URL; URLs with embedded credentials are rejected.
- Compatibility is covered by unit tests, mocked transports and local HTTP integration tests. Live smoke tests against Odoo 18/19 instances were not performed.

## Security

- **HTTPS and redirects:** remote instances must use HTTPS. Authenticated requests never follow redirects, so credentials are not forwarded to another origin.
- **Credentials:** profiles (URL, database, login, API key) are stored in Raycast `LocalStorage`, documented by Raycast as a local encrypted database scoped to the extension. API keys are never logged, cached, placed in URLs or included in error messages. The profile form masks the key.
- **URLs and errors:** URLs with embedded credentials are rejected. Server error text is stripped of HTML, markdown-escaped and truncated before display.
- **Least privilege:** use a dedicated least-privilege Odoo user and a revocable API key. The extension is read-only, but the API key inherits the permissions of its Odoo user.
- **Data handling:** business records are not persisted. `Cache` holds only non-secret schema, transport, multi-company and menu metadata per profile. Deleting a profile clears its local data and cache but does not revoke the API key in Odoo.
- **Threat-model limits:** anyone with access to your unlocked OS account or backups containing Raycast data may access saved profiles. Use OS account security and a revocable key.

## Troubleshooting

- **Authentication Failed** — check the login, API key and database name.
- **External API Not Available** — Odoo Online requires a Custom plan for external API access.
- **Not Found / Record Not Found** — the app/model may not be installed or the record is not accessible.
- **Insecure Connection** — use `https://` for remote instances; HTTP is only for localhost with the development preference enabled.
- **Redirect Blocked** — update the profile URL to the final Odoo base URL.
- **Access Denied** — the Odoo user lacks read access to that model or record.
- **Connection Error** — verify the instance URL and network connectivity.

## Development

```bash
npm install
npm run dev        # run in Raycast during development
npm test           # unit tests (Vitest)
npm run typecheck  # TypeScript
npm run build      # Raycast build
npm run lint       # Raycast lint (also validates package.json author)
```

Requires Node.js 22.22.2 or later. The extension uses only cross-platform Raycast APIs and Node `fetch` (no shell, filesystem, AppleScript or native modules). `npm run lint` validates the `author` field in `package.json` (currently `4ajmal`).

## Limitations

- Read-only: no create, write or confirm actions.
- Custom model browser (any `ir.model` with saved field selection) is not implemented yet.
- Multi-company scoping (`allowed_company_ids` selector) is not implemented; users see records from all companies their Odoo user can access.
- Search requires at least 2 characters and shows up to 5 results per model in cross-model search.
