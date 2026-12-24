/** A variable-font axis, e.g. `{ tag: "wght", min: 100, max: 900, defaultValue: 400 }`. */
export type Axis = {
  tag: string;
  min: number;
  max: number;
  defaultValue: number;
};

/** A static style key as Google writes it: `"400"`, `"700i"`. */
export type StyleKey = string;

export type Category = "Sans Serif" | "Serif" | "Display" | "Handwriting" | "Monospace";

export type Family = {
  family: string;
  category: Category;
  designers: string[];
  styles: StyleKey[];
  axes: Axis[];
  subsets: string[];
  /** Rank on fonts.google.com, 1 = most popular. */
  popularity: number;
  /** Rank by recent growth, 1 = fastest-rising. */
  trending: number;
  /** `yyyy-mm-dd`, or `""` when the source does not say. */
  dateAdded: string;
  lastModified: string;
  colorCapabilities: string[];
  isNoto: boolean;
  /** Tag path (`"/Sans/Geometric"`) → highest score across the family's axis locations, 0–100. */
  tags: Record<string, number>;
};

export type CatalogSource = "fonts.google.com" | "developer-api";

export type Catalog = {
  source: CatalogSource;
  /** Epoch ms, stored on disk, so `Date.now()` is correct here. */
  fetchedAt: number;
  families: Family[];
};
