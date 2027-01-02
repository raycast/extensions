<p align="center">
  <img src="assets/extension-icon.png" width="128" alt="Is It Alive? icon" />
</p>

<h1 align="center">Is It Alive?</h1>

<p align="center">
  Raycast extension that monitors status pages so you can quickly answer: <strong>is the outage on my side or theirs?</strong>
</p>

<p align="center">
  Add status page URLs, get a color-coded list of services, and drill into component-level detail with uptime history — without opening a browser tab.
</p>

## Screenshots

<p align="center">
  <img src="metadata/is-it-alive-1.png" alt="Monitored sites list with live status" width="720" />
</p>

<p align="center">
  <em>Site list — parallel fetch, status subtitles, and quick access to details.</em>
</p>

<p align="center">
  <img src="metadata/is-it-alive-2.png" alt="Status detail view with 90-day uptime charts" width="720" />
</p>

<p align="center">
  <em>Detail view — component breakdown, active incidents, and 90-day uptime history.</em>
</p>

## Features

- **Site list** — parallel fetch, status subtitle, incident accessories
- **Add / edit / delete** — sites stored in Raycast local storage
- **Detail view** — overview, active incidents, per-component status
- **Uptime charts** — 90-day SVG bar history with uptime percentage

## Usage

1. Open **Is It Alive?** in Raycast
2. Add a status page URL (display name is optional — it defaults to the page title)
3. Press Enter to preview

## Supported status pages

The extension finds the provider when you add a URL.

- **Platforms:** Statuspage.io, incident.io, Better Stack, Instatus, Rootly, Datadog, OnlineOrNot, FireHydrant, Checkly, Uptime.com, OutageDeck, and RSS feeds
- **Services:** AWS, Google Cloud, Google Workspace, Google Search, Google AI Studio, Salesforce, Heroku, and Railway

See [supported status pages](SUPPORTED-PAGES.md) for examples, URL formats, and the limits of each provider.

## Development

See the [development guide](https://github.com/Aler1x/is-it-alive/blob/main/.github/DEVELOPMENT.md) for the setup, the project structure, and the steps to add a provider.

## License

MIT
