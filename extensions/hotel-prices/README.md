# Hotel Prices

Search hotels for your dates in Raycast and compare what every booking site asks for the same stay.

1. Type a city, a district or a place ("hotels near Times Square"), choose the check-in date, nights, adults and currency.
2. The list shows the price per night, the price of the whole stay, the rating and "less than usual" deals. Sort it by price or by rating.
3. Press Enter on a hotel to compare the booking sites: Booking.com, Expedia, Agoda, the hotel's own site and others, with the free-cancellation deadline. Press Enter on a site to open the offer.

Prices are the ones Google Hotels shows. This extension is not made by Google.

**Paid service:** searches run through the Apify Actor [Google Hotels Scraper](https://apify.com/clearcaption/google-hotels-scraper), which charges per result ($2.53 per 1,000 hotels with a price on the Apify Free plan). The cost is paid from your Apify credit. The free plan's $5 monthly credit covers a limited number of searches (about 200 searches for 10 hotels); after that you need a paid Apify plan or extra usage. See the [Actor pricing](https://apify.com/clearcaption/google-hotels-scraper) and [Apify pricing](https://apify.com/pricing).

## Setup (requires an Apify account)

1. Create an Apify account: https://console.apify.com/sign-up (the free plan includes $5 of credit every month).
2. Copy your API token from https://console.apify.com/settings/integrations and paste it into the extension preferences.

## What it costs

The searches run on Apify with your token and use your Apify credit. On the free plan:

- A hotel with a price for your dates: $0.00253. A search for 10 hotels is about $0.03.
- The booking sites of one hotel: about $0.01.
- Hotels without a price for your dates are free.

So the free monthly credit covers about 200 searches for 10 hotels.

Also available as an [npm package](https://github.com/Andrii2203/clearcaption-hotels-js), a [Python client](https://github.com/Andrii2203/clearcaption-google-hotels) and an [MCP server / no-code Actor](https://apify.com/clearcaption/google-hotels-scraper).
