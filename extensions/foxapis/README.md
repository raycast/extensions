# FoxAPIs

Find a work email, and follow new SEC Form D raises and US layoff records, from Raycast. Every record that has a public source opens to it.

## Setup

1. Get a FoxAPIs key (no card, free starting credits): https://foxapis.com/trial?ref=raycast
2. Open any FoxAPIs command in Raycast and paste the key into **FoxAPIs Key**. Raycast stores it and the extension sends it only to `api.foxapis.com`.

## Commands

- **Find Work Email**: give a company website and, optionally, a person's name. Shows the best email and its check result (verified, risky or invalid).
- **Search New Form D Raises**: SEC Form D filings from the last 3 days, newest first. Type a two-letter state to follow one state. A Form D is a notice of a private sale of securities, not a funding announcement.
- **Search Layoff Records**: US layoff records from the last 14 days, newest first: state layoff (WARN) notices (only for the states FoxAPIs covers) and SEC 8-K layoff filings, each with its source link. Type a two-letter state to follow one state (it then returns state notices only).

## Cost

Each record returned is charged in FoxAPIs credits; a search that returns nothing, or a call that fails, is not charged. Current prices: https://foxapis.com/pricing?ref=raycast . A list command makes one call each time it opens or when the state changes.

Do not use these results to decide on employment, credit, insurance, housing or any other eligibility of a person.
