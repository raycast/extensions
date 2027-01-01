# Journal Metrics

Look up scholarly journals with [OpenAlex](https://openalex.org) using your free OpenAlex account and API key, without leaving Raycast. Search by journal title or ISSN, browse results with a compact preview, and open a full details screen with citation metrics, indexing signals, topics, and publication history.

## Features

- **Search Journals** — type a journal name or an ISSN in the search bar. Results come from OpenAlex, and the selected journal shows a compact preview with the three key metrics (2-year mean citedness, h-index, and i10-index) along with total works, citations, and DOAJ status, plus publisher, country, and type. Press Return or choose **View Journal Details** to open the full details screen. A complete ISSN goes straight to the free ISSN lookup, whether you enter the print ISSN, the electronic ISSN, or the ISSN-L.
- **Journal details screen** — opened from a search result or directly by **Look Up Selected ISSN**. Everything is laid out in a single column of compact tables: identity (alternate titles, all ISSNs, publisher, country, type, publication years, homepage, and OpenAlex, MAG, Wikidata, and NLM IDs), metrics (2-year mean citedness with its definition, h-index, i10-index, works, open access works, and citations), indexing signals (open access, DOAJ with the year it joined, SciELO, OJS, CWTS Core, high OA rate, suspected hijacked, and the OpenAlex `listed_in` tags), editorial data (APC, APC prices, OA flip year, and societies), top topics with their share and field, and a 10-year publication history table. Press Return to open the journal in OpenAlex, or Escape to go back to the search results.
- **Look Up Selected ISSN** — select text that contains an ISSN in any app, run the command, and the full details screen opens for the first valid ISSN in the selection. Escape returns to a single-row list with the journal summary, where you can read the selected text again or open the details screen again.
- **Actions** — View Journal Details, Open in OpenAlex, Open Homepage, Copy ISSN, and Copy JSON.
- **Local cache** — journal records are kept for 7 days and search results for 1 hour on your Mac, so repeated lookups do not spend OpenAlex budget.

## Setup

Journal Metrics uses your own free OpenAlex API key for every request.

1. Go to [openalex.org](https://openalex.org) and sign in.
2. Open **Settings → API key** (short path: `openalex.org/settings/api`).
3. Create or copy your free API key.
4. In Raycast, open the Journal Metrics extension preferences and paste the key into **OpenAlex API Key**.

The key is stored in Raycast's extension preferences and sent only to `api.openalex.org` in the `Authorization` header. Requests never put the key in a URL.

### Why an API key is required

Without a key, OpenAlex gives every request from the same network a shared budget of $0.10 per day and 10 requests per second. A free key gives you $1 per day and 30 requests per second. With the free key:

- Looking up a journal by ISSN is free.
- Searching journals by title costs $0.001 per request.
- Cached lookups cost nothing.

## Commands

| Command               | Description                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| Search Journals       | Search OpenAlex by journal name or ISSN, preview each result, and open its full details screen. |
| Look Up Selected ISSN | Read the selected text in the frontmost app, extract an ISSN, and open its full details screen. |

## Actions and shortcuts

| Action                     | Shortcut                                                      | Description                                                                                                       |
| -------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| View Journal Details       | Return (search results)                                       | Open the full details screen for the selected journal. Press Escape to go back to the results.                    |
| Open in OpenAlex           | Return (details screen), Command + Return (search results)    | Open the journal's OpenAlex page in your browser.                                                                 |
| Open Homepage              | Command + Return (details screen, when a homepage is listed)  | Open the journal's homepage when OpenAlex lists one. Also available from search results in the Action Panel.      |
| Copy ISSN                  | Command + Return (details screen, when no homepage is listed) | Copy the journal's ISSN-L (or first ISSN) to the clipboard. Available from search results and the details screen. |
| Copy JSON                  | —                                                             | Copy the journal's OpenAlex JSON. Available from search results and the details screen.                           |
| Retry / Try Again          | —                                                             | Re-run the last lookup from an error or empty state.                                                              |
| Open Extension Preferences | —                                                             | Available from error states, such as an invalid API key.                                                          |

In search results, **View Journal Details** is the primary action (Return) and **Open in OpenAlex** is the secondary action (Command + Return). On the details screen, **Open in OpenAlex** is the primary action (Return); **Open Homepage** is the secondary action (Command + Return) when the journal lists a homepage, and **Copy ISSN** takes that slot when it doesn't.

Press ⌘ K to open the Action Panel. Escape on the details screen returns to the previous list (the search results or the looked-up journal). In **Look Up Selected ISSN**, the Action Panel also offers **Read Selected Text Again** and **Search Journals**.

## Permissions

- **Selected text** — used only by **Look Up Selected ISSN** to read the text you selected in the frontmost app and extract an ISSN. Nothing else in the selection is stored or sent anywhere.
- **Network** — requests go directly to `https://api.openalex.org`.

Journal Metrics has no telemetry or analytics and does not use the Keychain beyond Raycast's own extension preferences.

## Preferences

| Preference       | Required | Description                                                                                    |
| ---------------- | -------- | ---------------------------------------------------------------------------------------------- |
| OpenAlex API Key | Yes      | Password field for your free OpenAlex API key. Get one at `openalex.org → Settings → API key`. |

## Empty states

The commands explain what happened instead of showing an empty list:

- **No Journals Found** — OpenAlex has no journal matching the title. Try another title or an ISSN; **Retry** repeats the search.
- **Invalid ISSN** — the number's check digit is wrong. Validation happens before any network request. An ISSN has eight characters; the last one can be `X`.
- **ISSN Not Found** — OpenAlex has no record for that ISSN (HTTP 404). Check the number or search by title.
- **Rate Limit Reached** — OpenAlex's daily budget or rate limit for your key is exhausted. The message shows how long until it resets.
- **Invalid API Key** — OpenAlex rejected the key (HTTP 401 or 403). The Action Panel has **Open Extension Preferences**.
- **Connection Failed / Request Failed** — OpenAlex could not be reached or returned an unexpected response. Use **Retry**.
- **No Selected Text / No ISSN Found** — for **Look Up Selected ISSN**, select text that contains an ISSN and use **Try Again**, or switch to **Search Journals**.

## Limitations

- OpenAlex is the only data source. Metrics, indexing flags, topics, and counts come from OpenAlex and can differ from other services.
- OpenAlex does not provide proprietary journal metrics such as Journal Citation Reports metrics, CiteScore, SJR, SNIP, or Qualis. Journal Metrics does not calculate quartiles or percentiles.
- **2-year mean citedness** is the average number of citations received in the latest complete calendar year by works published in the two preceding years, divided by the number of those works.
- Search shows up to 20 best matches from OpenAlex and does not paginate. Title searches cost $0.001 each and are cached for 1 hour.
- **Look Up Selected ISSN** reads the text selected in the frontmost app, so the extension is available on macOS only.
- Sources without an ISSN (some repositories) can appear in search results but cannot be opened by ISSN; their card shows the data returned by the search.
- Search results and cached records reflect OpenAlex data as of the last request; journal records are cached for 7 days.
- The extension is English-only and formats numbers in US English.

## Data source

All journal data comes from [OpenAlex](https://openalex.org), an open catalog of scholarly works, authors, sources, and institutions. OpenAlex data is available under CC0.
