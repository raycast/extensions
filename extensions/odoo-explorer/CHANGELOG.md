# Odoo Explorer Changelog

## [Variant & contact improvements] - {PR_MERGE_DATE}

### Improvements

- Product search displays variant attributes and codes, supports searching by variant attribute value, and includes attribute rows in detail views.
- Contact details include related company and country; both are searchable, and related company appears in list rows when set.
- Search Odoo's empty-query screen now lists every enabled model, including CRM Leads, Project Tasks and Helpdesk Tickets.
- Detail views no longer repeat the title as a field row.

## [Initial Version] - 2026-12-22

### Features

- **Search Odoo (cross-model)**: type 2+ characters to search all enabled models in parallel (up to 5 results per model), grouped by model section, plus matching visible Odoo menus in a Menus section. Empty query shows model shortcuts; results include "Search Only in Model" with the query prefilled.
- **Menu search**: visible menus from `load_web_menus` are cached per profile and filtered locally in Odoo menu sequence order; only window/client navigation actions are included and opened via Odoo URLs. Menu results offer **Save as Quicklink** (Raycast Quicklink prefilled with the menu URL/name/icon) and Copy Menu URL.
- **Direct model commands**: Search Contacts, Search Products, Search Sale Orders, Search Invoices and Search Purchase Orders. Each command supports native Raycast aliases and hotkeys. CRM Leads, Project Tasks and Helpdesk Tickets can be enabled in Odoo Explorer Configuration → Model Settings for cross-model Search Odoo. Root menu order: Search Odoo, Search Contacts, Search Products, Search Sale Orders, Search Invoices, Search Purchase Orders, Odoo Explorer Configuration.
- **Odoo Explorer Configuration command**: choose which models cross-model Search Odoo searches, reorder them, reset to defaults. Defaults to Sale Orders, Invoices, Contacts, Products and Purchase Orders. The initial Search Odoo shortcut list shows only those five core models; CRM Leads, Project Tasks and Helpdesk Tickets remain available in cross-model search when enabled in Model Settings.
- **Record details**: search-focused view showing only identifying/search/status fields (title, identifiers, search fields, status/type, company), copy JSON of that subset, copy URL/ID, open in Odoo.
- **Easier settings**: a single top-level Odoo Explorer Configuration command exposes Manage Profiles, Model Settings and Extension Preferences (no separate Model Settings/Manage Profiles root commands).
- **Multiple profiles**: add, edit, test, activate and delete Odoo connection profiles; switch profiles from any command.
- **Automatic API detection**: JSON-2 API for Odoo 19+ with automatic fallback to legacy JSON-RPC for older instances.
- **Minimal row display**: title + 1–2 subtitle identifiers + status/type only; monetary amounts, prices, expected revenue and stock quantities are excluded from rows and list requests.
- **Multi-company labels**: when the user can access more than one company, company-scoped rows show the record's company name.
- **Faster initial load**: Search Odoo defers field metadata until a query is typed and reuses verified connections for 30s while navigating.
- **Metadata caching**: cached field metadata and transport detection per profile.
- **Graceful optional fields**: products still load without the On Hand column when the user cannot read stock quantities.
- **Cross-platform**: works on Raycast for macOS and Windows (`platforms: ["macOS", "Windows"]`; cross-platform and platform-specific shortcuts).
- **Security hardening (V1):** HTTPS is enforced for remote instances (HTTP only for loopback with an explicit development preference); authenticated API requests never follow redirects; non-empty searches no longer fall back to unfiltered results when no search fields are available.
- **Security and correctness (Phase 2/3):** URLs with embedded credentials are rejected; connection verification cache no longer retains raw API keys; server error text is sanitized and truncated; Odoo browser URLs are normalized; unsupported filters are hidden via metadata validation; record-not-found errors are distinct; search errors keep the search bar/filter editable; Model Settings only reports success when saving succeeds.
- **Search performance (Phase 4):** cross-model results stream per model instead of waiting for the slowest; menu loading is decoupled from record results; concurrent JSON-RPC authentication requests are deduplicated.
- **Read-only**: no write operations are performed against Odoo.
- **UI hardening**: markdown is escaped in the detail view; profile form warns to use HTTPS.
- **Store review fixes**: legacy JSON-RPC authentication and menu loading now match the Odoo API signatures for Odoo 14–19; the Invoices "All" filter only returns invoice/refund move types (no journal entries); switching or editing profiles from Model Settings reloads the connection; every command shows "Odoo Explorer" as its subtitle.
