/** Aggregate picker value passed to list-style APIs (`machines.list({ region: "all" })`). */
export const ALL_REGIONS = "all" as const;

type AllRegionsToken = typeof ALL_REGIONS;

/** Concrete region id (`"fra"`, `"nyc"`, …) or the {@link ALL_REGIONS} aggregate token. */
export type SelectedRegion = AllRegionsToken | (string & {});
