# Wildberries Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Added **Search Products** command with catalog sorting, price range and rating/original/in-stock filters, WB Wallet vs. regular pricing, toggleable preview pane, pagination, and direct URL or article ID lookup.
- Added **Inspect Product** command supporting product URLs, numeric article IDs, fallback text, and public recent history with basket CDN specifications, sizes and stock, price history, seller profile, customer reviews, and Q&A.
- Added read-only **My Wildberries** hub for active deliveries (with concealed pickup code and address copy), purchase history, shopping cart totals, favorites, and account and pickup point summary.
- Added **Session & Transport** command with zero-network local diagnostics, multi-browser cookie import (Cookie header, Copy as cURL, Cookie-Editor JSON, session bundles, HAR, Netscape `cookies.txt`, and DevTools headers), encrypted `LocalStorage` persistence, and automatic 4-tier TLS transport detection (`wreq-js`, `impit`, `curl-impersonate`, and built-in Node `fetch`).
