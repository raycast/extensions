# Bright Data

Search the web, read any public page as Markdown, and get structured data from 1,300+ sites with [Bright Data](https://brightdata.com/?utm_source=alg&utm_medium=referral&utm_campaign=oss-repos&utm_content=raycast-extension). Bright Data handles proxies, CAPTCHAs and bot detection, so pages that block ordinary requests still load.

## Setup

1. Create a free [Bright Data account](https://brightdata.com/?utm_source=alg&utm_medium=referral&utm_campaign=oss-repos&utm_content=raycast-extension). Its free tier renews every month and covers 5,000 searches, page reads or scraper records, with no credit card required.
2. Create an API key in [Account settings](https://brightdata.com/cp/setting/users).
3. Paste the key into the extension's **API Key** preference.

On first use the extension creates two zones in your account: `raycast_serp` for searches and `raycast_unlocker` for reading pages. To use zones you already have, set them in the extension preferences.

## Commands

- **Search Web**: search Google or Bing, then read any result as Markdown, open it, or copy it as a link.
- **Read Web Page**: read any public page as Markdown, ready to copy or paste.

## AI Tools

Mention `@bright-data` in Raycast AI:

- **Search Web**: finds current information and URLs on Google or Bing.
- **Read Page**: reads a page in full as Markdown.
- **Find Scrapers** and **Run Scraper**: return structured JSON for sites like Amazon, YouTube, Zillow and Reddit. Each URL is billed as one record, and Raycast asks you to confirm before a scraper runs.
- **Get Scraper Results**: collects the results of a scraper run that takes longer than a minute or two.

Example prompts:

- `@bright-data what are people saying about the new iPhone?`
- `@bright-data summarize https://en.wikipedia.org/wiki/Web_scraping`
- `@bright-data get the price and rating of https://www.amazon.com/dp/B0DB69CZGL`
