export const SITE = "https://macbrowse.com";

// Names the extension, so Mac Browse can tell it from scrapers and let it through.
export const HEADERS = { "User-Agent": "Mozilla/5.0 (Macintosh; Mac OS X) Raycast MacBrowse-Extension/1.0" };

export type PriceType = "free" | "freemium" | "paid" | "subscription";

/** One app as /api/search returns it. Only the fields the extension reads. */
export type App = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  category: string;
  icon: { url: string } | null;
  priceType: PriceType;
  domain: string;
  url: string;
  href: string;
  featured: boolean;
  /** A paid place: "featured", or "listing" for a one-time paid Listing. Lists put these apps first. */
  placement?: "featured" | "listing" | null;
  /** The running deal's short title, such as "40% off". */
  deal?: string | null;
};

/** A list of apps a page of Mac Browse shows: a category, a deal list, alternatives, a guide. */
export type AppsResponse = { items: App[]; href?: string };

export type DealApp = Omit<App, "deal"> & {
  deal: { title: string; code: string | null; endsAt: string; ends: string };
};
export type DealsResponse = { items: DealApp[] };

export type PopularApp = { slug: string; name: string; does: string; count: number; href: string };

export type GuideLink = { slug: string; label: string; count: number; href: string };
export type GuidesResponse = { best: GuideLink[]; groups: Array<{ group: string; problems: GuideLink[] }> };

export type SearchResponse = { featured: App[]; items: App[]; latest?: App[] };
export type CategoryResponse = { items: App[]; total: number; page: number; pages: number };

export const CATEGORIES: Record<string, string> = {
  business: "Business",
  "developer-tools": "Developer Tools",
  education: "Education",
  entertainment: "Entertainment",
  finance: "Finance",
  games: "Games",
  "graphics-design": "Graphics & Design",
  "health-fitness": "Health & Fitness",
  lifestyle: "Lifestyle",
  medical: "Medical",
  music: "Music",
  news: "News",
  "photo-video": "Photo & Video",
  productivity: "Productivity",
  reference: "Reference",
  "social-networking": "Social Networking",
  utilities: "Utilities",
};

export const PRICES: Record<PriceType, string> = {
  free: "Free",
  freemium: "Freemium",
  paid: "Paid",
  subscription: "Subscription",
};

export const absolute = (path: string) => (path.startsWith("http") ? path : `${SITE}${path}`);

export const pageUrl = (app: App) => absolute(app.href);

export const categoryLabel = (key: string) => CATEGORIES[key] ?? key;

/** The app's own site, tagged so its analytics can tell the visit came from Mac Browse. Tags already in the link win. */
export function websiteUrl(app: App): string {
  try {
    const link = new URL(app.url);
    const tags = { utm_source: "macbrowse.com", utm_medium: "raycast", ref: "macbrowse.com" };
    for (const [key, value] of Object.entries(tags)) if (!link.searchParams.has(key)) link.searchParams.set(key, value);
    return link.toString();
  } catch {
    return app.url;
  }
}
