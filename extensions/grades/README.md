# Grades.com

Search your Google reviews and the reviews from other review sites in [Grades.com](https://www.grades.com), the review management platform for businesses, right from Raycast: draft AI replies to copy, see review summaries and send review requests.

Grades.com is a paid service: new accounts get a 14-day free trial, then plans start at $29 per location per month ([pricing](https://www.grades.com/pricing)). Requires a Grades.com account and a Grades.com API key (see Setup).

## Commands

| Command | What it does |
|---|---|
| Search Reviews | Search reviews by words, filter by rating or "Needs Reply", and open the full text. |
| Reviews Needing Reply | The reviews that have no reply yet. |
| Draft Reply | Pick a review and get an AI-drafted reply in the voice set for your business. Copy it or paste it where you reply. |
| Review Summary | Total reviews, average rating, counts per star and per review site for the last 7, 30 or 90 days, this or last month, this year or the last 12 months. |
| Send Review Request | Email one customer a review request with your Grades.com campaign, after you confirm. |
| Search Businesses | The businesses your API key reaches. The one you choose is remembered by the other commands. |

Reply drafts are drafts: this extension never saves or posts a reply on any review site. Each draft counts toward the monthly AI drafts of your plan.

## Setup

1. You need a Grades.com account. See the plans at https://www.grades.com/pricing.
2. Open https://my.grades.com/connect and create an API key with the scopes `reviews:read`, `reviews:write` and `companies:read`. Without `reviews:write`, Draft Reply and Send Review Request do not work; the other commands do.
3. Run any Grades.com command in Raycast and paste the key when asked. You can change it later in the extension preferences.

If your key reaches several businesses, press `⌘ B` (`Ctrl B` on Windows) in a review list or the summary to switch, or use Search Businesses.

## Good to know

- The extension talks only to `https://app.grades.com` over HTTPS, with your API key.
- Some review sites do not allow their review text to be shown in other apps. Those reviews are still listed, with a note in place of the text and a link to the review.
- Ask every customer for a review the same way: do not pick only happy customers, and do not offer anything in return.

## More

- Grades.com: https://www.grades.com
- Other Grades.com integrations: https://www.grades.com/integrations
- Help: support@grades.com
