# ASO Keywords

ASO Keywords is a Raycast extension for app developers. It provides keyword popularity estimates, App Store rank checks, and metadata checks.

The extension and its data service are free within daily limits. Sextanta, the Mac app behind this service, also has paid plans: see [pricing](https://sextanta.com/pricing/). You don't need a plan or an account to use the extension, and a plan doesn't change its limits.

## Commands

- **Check Keyword Popularity** — Estimates App Store search popularity on a 5–100 scale for up to 20 comma-separated keywords across 50 countries.
- **Find App Rank** — Lists apps in the order returned by Apple's iTunes Search API, up to 200, and shows the position of your app by name, ID, or App Store link.
- **Check App Metadata** — Reviews title, subtitle, and keyword field for limits, repeated words, and App Review risks, and returns a cleaned keyword field.

## Data

Keywords and metadata are sent to api.sextanta.com. No account, device or usage data is sent, and requests are counted per network to apply daily limits. Metadata texts are not stored. Checked keywords remain in a shared popularity cache with no link to who asked. App search requests go from your computer directly to Apple. Daily limits per network apply, popularity is an estimate and not a number of searches, and the extension is not affiliated with Apple.
