# Development

You need [Raycast](https://raycast.com), Node.js, and npm.

```bash
npm install
npm run dev      # run in Raycast dev mode
npm test         # run the tests
npm run lint     # lint and format check
npm run build    # production build
```

## Project structure

```
src/
  check-status-pages.tsx # main list command
  types.ts               # shared types: SiteProvider, StatusAdapter, StatusSnapshot
  adapters/
    index.ts             # provider detection and registry
    {provider}/
      index.ts           # the adapter
      types.ts           # API types of the provider
  components/
    site-form.tsx        # add and edit form
    region-filter-form.tsx # region fields of the form
    site-detail.tsx      # detail view with uptime charts
  hooks/
    use-sites.ts         # saved sites in local storage
  lib/
    fetch-json.ts        # JSON fetch helper
    url.ts               # URL normalization
    indicator.ts         # severity order of statuses
    day-history.ts       # 90-day history from time spans
    uptime-chart.ts      # SVG chart and uptime math
    snapshot-text.ts     # uptime labels and status descriptions
    snapshot-compact.ts  # smaller snapshots for the list
    status-colors.ts     # status colors and icons
    region-catalog.ts    # regions of AWS and Railway
    regions.ts           # region filter
    suggested-sites.ts   # suggested sites in the list
tests/                   # one file for each adapter or helper
```

## Add a provider

1. Add the provider to `SiteProvider` in `src/types.ts`.
2. Add the API types in `src/adapters/{provider}/types.ts`.
3. Write the `StatusAdapter` (`detect` and `fetchSnapshot`) in `src/adapters/{provider}/index.ts`.
4. Add the adapter to `adapters` and `DETECTION_ORDER` in `src/adapters/index.ts`.
5. Add the provider to the `switch` in `src/lib/region-catalog.ts`.
6. Add a test, and add the provider to [SUPPORTED-PAGES.md](SUPPORTED-PAGES.md).

Each adapter returns the same `StatusSnapshot` shape, so the UI does not depend on the provider.

Put hostname checks before network checks in `DETECTION_ORDER`. Put checks that download a full HTML page near the end.

## Publish

1. Run `npx @raycast/api@latest pull-contributions` if the Store copy has changes from other people.
2. Add the changes to `CHANGELOG.md` with the `{PR_MERGE_DATE}` placeholder.
3. Run `npm run publish`. This command opens a pull request in `raycast/extensions`.
