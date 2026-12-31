# DOT Bid Prices

Run **Search DOT Bid Prices** and type `AR milling`. Arkansas pavement milling has a median of $5.20 per square yard. The middle half runs from $2.60 to $11.00. Hover over the median for the reporting period and the band for the sample size.

Press Return to **Copy Estimate Citation** with the state, unit, period, sample, range and source. **Open Full State Benchmarks** opens the state's price page or the index table for comparisons. **Copy Median** copies just the displayed value. Search and copying work offline.

## What the numbers mean

- **Winning unit prices** cover 472 published groups in 21 states. Match pay item, quantity and specifications before using a price. A missing group has no published price.
- **Annual changes** compare 2025 with 2026 medians for matched DOT item codes in 32 states.
- **Public bid spreads** measure the gap between the two lowest bids as a percentage of the low bid. Coverage years vary across the 18 states. A spread cannot tell you the winner's profit.

Each band runs from the 25th to the 75th percentile. The snapshots stay fixed until the extension is updated.

## Sources

VelocityBids, [US State and Local Public Bid Benchmarks](https://github.com/deep-velocity/public-bid-benchmarks), release 2026-12-21-r2, and the [2027 index](https://www.velocitybids.ai/bid-tabs/2027-index) dated December 29, 2026. The public aggregates were reformatted as JSON. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) applies to the benchmark compilation. Code is MIT licensed.

Use Node 22.22.2 or later. Run `npm ci`, `npm test`, `npm run lint` and `npm run build`.
