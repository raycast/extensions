# Launch Directory Network for Raycast

Search new product launches across all 52 launch and discovery sites of
[The Launch Directory](https://thelaunchdirectory.com) network from the Raycast launcher.

> **Listings can be free or paid.** There is a free listing, and a paid launch ($5 one-off) is also
> offered. See [the submit page](https://thelaunchdirectory.com/submit) for the options. Raycast never takes a payment:
> you choose and pay on the site itself.

## Commands

- **Search Launches**: type to search every site at once (typo tolerant). Each company shows once, with every site it
  is live on and its votes. Clear the search to browse the newest or most voted launches.
- **Browse Launch Sites**: all sites in the network with their live listings, submit page and developer docs.
- **Plan Launch**: enter your product's website and pick sites (or none for all). You get each site's submit page with
  your URL already filled in. You sign in and submit on each site yourself; nothing is submitted or paid from Raycast.

## Privacy

No account or API key. The extension calls the network's public read-only endpoint
`https://thelaunchdirectory.com/mcp/network` and sends what each command needs: your search words and sort order
(Search Launches), or your product URL and the site keys you picked (Plan Launch). To show icons, Raycast loads
each result's favicon by its domain (`getFavicon`). Nothing else is sent.

Made by [Zinn Digital](https://zinndigital.com).
