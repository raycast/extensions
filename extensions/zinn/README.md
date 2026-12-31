# Zinn Deploy and Hosting for Raycast

Your [Zinn Deploy](https://zinndeploy.com) apps and [Zinn Hosting](https://zinndigital.com) sites, one keystroke away.

## Free and paid plans

The extension is free. It shows what is in your Zinn account:

- **Zinn Deploy** includes one free app per account. More apps need a paid plan:
  [Zinn Deploy pricing](https://zinndeploy.com/pricing).
- **Zinn Hosting** has paid plans, some with a free trial:
  [Zinn Hosting pricing](https://zinndigital.com/pricing).

## Commands

- **Search Apps** (Zinn Deploy): every app with its status and current release. Open the live URL, read the
  latest logs from every instance, copy the address, or roll back to the previous release in one step.
  Rollback only offers releases created since 28 December 2026 that are confirmed to have gone live; for older
  ones, use the app's page in the dashboard.
- **Search Sites** (Zinn Hosting): search your WordPress, WooCommerce, PHP and static sites by domain. Open the
  site, its WordPress admin, or its page in the Zinn dashboard.

## Setup

1. Sign in at [app.zinndigital.com](https://app.zinndigital.com) and open **Developers → API keys**.
2. Create a key (it starts with `zdk_live_`).
3. Paste it into the extension's **API Key** preference the first time you run a command.

The key stays in Raycast's encrypted preferences and is only sent to the **API Address** preference, which is
`https://api.zinndigital.com` unless you change it. Change it only if Zinn support asks you to.

## Source

This extension is maintained by Zinn Digital in the platform repository (`integrations/raycast`) and mirrored
here. Questions: [zinndigital.com/contact](https://zinndigital.com/contact).
