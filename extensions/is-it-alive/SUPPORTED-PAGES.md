# Supported status pages

The extension finds the provider when you add a URL. It tries the providers in the order of this table. RSS is the last option.

| Provider | Examples | Detection |
| --- | --- | --- |
| [Railway](#railway) | [status.railway.com](https://status.railway.com) | Hostname |
| [OutageDeck](#outagedeck) | [outagedeck.com/providers/github](https://outagedeck.com/providers/github) | Provider URL |
| [AWS](#aws) | [health.aws.amazon.com](https://health.aws.amazon.com/health/status) | Hostname |
| [Salesforce Trust](#salesforce-trust) | [status.salesforce.com/products/Heroku](https://status.salesforce.com/products/Heroku), [status.heroku.com](https://status.heroku.com) | Hostname |
| [Google Cloud](#google-cloud-workspace-and-search) | [status.cloud.google.com](https://status.cloud.google.com), `status.cloud.google.com/products/vertex-gemini-api` | URL |
| [Google Workspace](#google-cloud-workspace-and-search) | [google.com/appsstatus/dashboard](https://www.google.com/appsstatus/dashboard/) | URL |
| [Google Search](#google-cloud-workspace-and-search) | [status.search.google.com](https://status.search.google.com) | URL |
| [Google AI Studio](#google-ai-studio) | [aistudio.google.com/status](https://aistudio.google.com/status) | Hostname |
| [Apple](#apple) | [apple.com/support/systemstatus](https://www.apple.com/support/systemstatus/) | URL |
| [PlayStation](#playstation) | [status.playstation.com/en-US](https://status.playstation.com/en-US/) | Hostname |
| [Midjourney](#midjourney) | [status.midjourney.com](https://status.midjourney.com) | Hostname |
| [incident.io](#incidentio) | [status.openai.com](https://status.openai.com), [linearstatus.com](https://linearstatus.com) | `/proxy/{host}/component_impacts` |
| Better Stack | [status.yachtway.com](https://status.yachtway.com) | `/index.json` (JSON:API) |
| [Instatus](#instatus) | [instat.us](https://instat.us) | `/summary.json` |
| [Statuspage.io](#statuspageio) | [status.claude.com](https://status.claude.com), GitHub, Vercel | `/api/v2/summary.json` |
| [Rootly](#rootly) | [status.mistral.ai](https://status.mistral.ai) | `/api/v1/status.json` |
| [Datadog](#datadog) | [status.openrouter.ai](https://status.openrouter.ai) | `/config.json` |
| [OnlineOrNot](#onlineornot) | `*.onlineornot.com`, custom domains | Public summary API |
| [FireHydrant](#firehydrant) | [status.redis.io](https://status.redis.io) | `/data/payload.json` |
| [Checkly](#checkly) | [status.checklyhq.com](https://status.checklyhq.com) | `__NUXT_DATA__` payload in the page HTML |
| [Uptime.com](#uptimecom) | [status.uptime.com](https://status.uptime.com), [uptime.com/statuspage/hackerrank](https://uptime.com/statuspage/hackerrank) | React props in the page HTML |
| [RSS](#rss) | [status.x.ai](https://status.x.ai), [status.deepseek.com](https://status.deepseek.com) | `/feed.xml` and other common feed paths |

## Railway

- The live status and severity come from the active incidents, not from the day history.
- You can select the deployment regions to monitor. The filter keeps an incident that also affects a global component.

## OutageDeck

- Add any `outagedeck.com/providers/{slug}` URL. The public API needs no key.
- OutageDeck uses the official status feeds of cloud and SaaS vendors. It gives the status, the services, and the active incidents in one format.

## AWS

- The adapter reads the public `currentevents` endpoint (UTF-16 JSON) and the 12-month `historyevents.json` export on S3.
- Each component is a service in one region. A service without events in this period does not show.
- You can select the regions to monitor.

## Salesforce Trust

- The adapter uses the public `api.status.salesforce.com/v1` API.
- To monitor one product, add `https://status.salesforce.com/products/{Product}`. Examples are Heroku, Tableau, Mulesoft, and Slack.
- The bare domain shows the core Salesforce Services product.
- `status.heroku.com` is deprecated, so it shows the Heroku product from Salesforce Trust.

## Google Cloud, Workspace, and Search

The three dashboards have the same `incidents.json` and `products.json` feeds, so one adapter reads them.

- **One Google Cloud product:** Add `https://status.cloud.google.com/products/{product-name}`. The dashboard does not have these URLs. They only work in this extension.
  - `vertex-gemini-api` shows the Gemini API on Vertex.
  - `vertex-ai` shows all Vertex AI products.
- **All of Google Cloud:** The bare domain shows only products with recent incidents, because the full list has about 200 products.
- **Workspace and Search:** These dashboards show all products.
- **Search ranking updates:** The adapter ignores `SERVICE_INFORMATION` entries for Search. Search uses them for ranking updates that last for weeks.

## Google AI Studio

- The page covers the Gemini API, the Gemini Live API, and Google AI Studio. It is for developers who use API keys, not Vertex.
- The page has no REST API. The adapter calls the same protobuf-JSON RPC as the page.
- The RPC needs the public API key of the page. The adapter reads the key from the HTML each time, because Google changes it.

## Apple

- The adapter reads the English (US) data for all localized URLs.
- The data has no 90-day history, so the uptime is unknown.

## PlayStation

- The country comes from the URL. For example, `/en-GB` shows the United Kingdom.
- Without a country, the adapter shows the United States.
- The data has no 90-day history, so the uptime is unknown.

## Midjourney

- The components are the headlines of the page: image generation, the Discord bot, and the website.
- The adapter does not show the wait times.
- The data has no 90-day history, so the uptime is unknown.

## incident.io

- Detection tries incident.io before Statuspage. Some Statuspage hosts have similar proxy URLs, but they do not have `component_impacts`.
- The adapter follows redirects. For example, `status.linear.app` goes to `linearstatus.com`.
- Component names and groups come from `/proxy/{host}`.

## Instatus

- Detection tries Instatus before Statuspage. Instatus pages also answer on `/api/v2/summary.json`, but without some Statuspage fields.

## Statuspage.io

The 90-day history comes from the first source that the page has:

1. `/uptime_showcase` gives the bars and the uptime percentage.
2. `/api/v3/status-timeline` gives the incidents of each day. Cloudflare has this endpoint.
3. `/api/v2/incidents.json` gives only recent incidents. Days without an incident show as unknown.

**Cloudflare:** The page lists about 340 data centers. The adapter shows one row for each continent.

- A row shows a major outage only when more than half of its data centers are down.
- Maintenance does not count as down.

## Rootly

- The adapter reads `/api/v1/status.json`. It gives the overall status and the active incidents.
- The detail view shows no components and an unknown uptime. Only the page HTML has this data, and a Cloudflare bot challenge often blocks the HTML.

## Datadog

- `/config.json` has all components and incidents of the page.
- The adapter makes the 90-day bars and the uptime from the incident timelines, as the page does. Only partial and major outages count as downtime.
- Detection tries Datadog before OnlineOrNot, because OnlineOrNot can still know a custom domain that moved away.

## OnlineOrNot

- Hosted pages use `{subdomain}.onlineornot.com`.
- For a custom domain, the adapter sends the hostname to the same public API: `/v1/status_pages/{subdomain or hostname}/summary`.

## FireHydrant

- The current status comes from `/data/payload.json`.
- Detection tries FireHydrant before Checkly, because Checkly detection downloads the full HTML page.

## Checkly

- Checkly has no public JSON API for status pages. The adapter reads the Nuxt payload (`__NUXT_DATA__`) in the page HTML.

## Uptime.com

- The adapter reads the React props in the page HTML. It also calls the `/history` endpoint for the 90-day uptime and past incidents.
- Hosted pages (`uptime.com/statuspage/{slug}`) and custom domains work.

## RSS

RSS is for pages that block their API and HTML but keep a feed. For example, `status.x.ai` has a Cloudflare challenge, but `/feed.xml` is open.

- A feed has only incidents. The components come from the incident titles, for example `[Grok API] High error rate`.
- If the titles have no service name, the detail view shows no components. DeepSeek is an example.
- The day history marks the days with an incident. The feed has no official uptime percentage.
- The adapter reads the feed of the full site. `status.x.ai/grok-com` shows all xAI services.
