# WyrmRSS for Raycast

Browse unread articles and your Read Later list from a self-hosted WyrmRSS instance. Use **Browse Feeds** to open those views for a specific subscription. Open a preview to mark an article read or unread, save it for later, or open the original page. Search filters the articles currently loaded.

Inspired by [Semyon Surkov’s FreshRSS extension](https://github.com/raycast/extensions/tree/main/extensions/freshrss).

## Set up in Raycast

1. Use a self-hosted WyrmRSS instance running v0.43.0 or later. An instance admin enables Fever in **Settings → Integrations → Fever**.
2. Set a Fever password in the same section. Use your WyrmRSS username and the separate Fever password.
3. Open an extension command in Raycast and enter the instance HTTPS base URL (for example, `https://rss.example.com`), username, and Fever password.
4. Open **Browse Articles** for unread and saved posts, or **Browse Feeds** to choose a subscription.

See the [WyrmRSS Fever setup guide](https://github.com/wyrmrss/WyrmRSS/blob/main/site/src/content/docs/integrations/fever.md).
