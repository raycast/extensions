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
2. Open [Settings](https://polarrank.ai/app/settings) and name the key **Raycast**. Choose **Read only** for Search Articles or **No publishing** for all four commands. The extension does not need **Full access**.
3. Select **Create key**. Copy the key starting with `rp_live_` into the extension's **API Key** preference the first time you run a command.

Keys cover the whole workspace. For testing, use a separate workspace with sample data and check its publishing schedule before using Write Article.

The extension calls the Polar Rank REST API at `https://polarrank.ai/api/v1`. Writing an article uses one article from your monthly quota and takes a few minutes.
