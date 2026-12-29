import { Icon } from "@raycast/api";

const SITE = "https://designindex.xyz";

// The page of a tool's website that fits the search best: "pricing component" -> its pricing components.
export type MatchedPage = { word: string; url: string };
export type SearchResult = {
  id: number;
  tool_name: string;
  description: string;
  category: string;
  matchedPage: MatchedPage | null;
};
export type SearchResponse = { notes: string[]; results: SearchResult[] };
export type Tool = {
  id: number;
  tool_name: string;
  category?: string;
  pricing: "free" | "paid" | "free,paid";
  extended_description: string;
  og_image_link?: string;
  website_url: string;
};

// `search` is what lists the category when nothing is typed. The website's search ignores the word "tools", so that
// category uses the words its tools are found by.
export const CATEGORIES: Record<string, { title: string; search: string; icon: Icon }> = {
  icon: { title: "Icons", search: "icons", icon: Icon.Stars },
  font: { title: "Fonts", search: "fonts", icon: Icon.Text },
  colour: { title: "Colors", search: "colours", icon: Icon.EyeDropper },
  mockup: { title: "Mockups", search: "mockups", icon: Icon.Mobile },
  illustration: { title: "Illustrations", search: "illustrations", icon: Icon.Image },
  ui: { title: "UI Components", search: "ui", icon: Icon.AppWindowGrid3x3 },
  design_inspiration: { title: "Inspiration", search: "design inspiration", icon: Icon.LightBulb },
  tool: { title: "Tools", search: "design editor generator", icon: Icon.Hammer },
  skill: { title: "Agent Skills", search: "skills", icon: Icon.Wand },
};

export const PRICING = { free: "Free", paid: "Paid", "free,paid": "Free and paid" };

export const searchUrl = (query: string) => `${SITE}/api/search?q=${encodeURIComponent(query)}`;
export const toolUrl = (id: number) => `${SITE}/api/tools/${id}`;
export const pageUrl = (id: number, name: string) => `${SITE}/${id}/${encodeURIComponent(name)}`;

export const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");

// Some websites are stored without https://
export const websiteUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);
