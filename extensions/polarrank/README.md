# Polar Rank

[Polar Rank](https://polarrank.ai) agents write, fact-check and publish articles that get your business named in Google and ChatGPT. This extension brings your Polar Rank sites into Raycast.

You need a Polar Rank account with a [paid plan](https://polarrank.ai/#pricing) and an API key.

## Commands

- **Search Articles**: pick a site, see every article with its status (review, approved, scheduled, published), read the meta description, open it in Polar Rank or open and copy the published URL.
- **Write Article**: pick a site, type a keyword or buyer question, and Polar Rank starts writing the article.
- **Add Keywords**: add one or more keywords (one per line) to a site's plan.
- **Save to Knowledge**: save a URL or a block of text to a site's knowledge, so articles use your own facts.

## Setup

1. Sign in at [polarrank.ai](https://polarrank.ai) and add your site.
2. Open [Settings](https://polarrank.ai/app/settings) and create an API key (it starts with `rp_live_`).
3. Paste the key into the extension's **API Key** preference the first time you run a command.

The extension calls the Polar Rank REST API at `https://polarrank.ai/api/v1`. Writing an article uses one article from your monthly quota and takes a few minutes.
