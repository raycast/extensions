import type { Application } from "@raycast/api";
import type { Rules } from "./types.ts";

export type CategorySuggestion = Rules & { name: string; source: "ai" | "local" | "ai+local" };

type Topic = { name: string; keywords: string[]; appHints: string[]; sites: string[] };

/** Local catalog used directly and as a fallback when Raycast AI is unavailable. */
export const TOPICS: Topic[] = [
  {
    name: "Crypto & Trading",
    keywords: ["crypto", "trading", "bitcoin", "stocks", "invest", "finance", "market", "defi"],
    appHints: ["coinbase", "binance", "kraken", "robinhood", "tradingview", "ledger", "stocks", "phantom", "metamask"],
    sites: [
      "coinbase.com",
      "binance.com",
      "kraken.com",
      "robinhood.com",
      "tradingview.com",
      "coingecko.com",
      "coinmarketcap.com",
      "finance.yahoo.com",
    ],
  },
  {
    name: "Design Inspiration",
    keywords: ["design", "inspiration", "dribbble", "behance", "ui", "figma", "creative"],
    appHints: ["figma", "sketch", "framer"],
    sites: [
      "dribbble.com",
      "behance.net",
      "pinterest.com",
      "awwwards.com",
      "mobbin.com",
      "land-book.com",
      "godly.website",
    ],
  },
  {
    name: "Sports & News",
    keywords: ["sports", "news", "scores", "football", "soccer", "nba", "headlines"],
    appHints: ["news", "espn", "sports"],
    sites: [
      "espn.com",
      "theathletic.com",
      "cbssports.com",
      "bleacherreport.com",
      "news.google.com",
      "nytimes.com",
      "bbc.com",
      "cnn.com",
    ],
  },
  {
    name: "Messaging & Chat",
    keywords: ["messaging", "chat", "messages", "imessage", "dm", "communication"],
    appHints: ["slack", "beeper", "messages", "whatsapp", "telegram", "discord", "signal", "teams", "messenger"],
    sites: [
      "slack.com",
      "app.beeper.com",
      "web.whatsapp.com",
      "discord.com",
      "web.telegram.org",
      "messenger.com",
      "teams.microsoft.com",
    ],
  },
  {
    name: "Social Media",
    keywords: ["social", "twitter", "instagram", "facebook", "tiktok", "reddit", "linkedin", "threads"],
    appHints: ["twitter", "instagram", "facebook", "tiktok", "reddit", "linkedin", "threads", "bluesky"],
    sites: [
      "x.com",
      "twitter.com",
      "linkedin.com",
      "instagram.com",
      "facebook.com",
      "threads.net",
      "reddit.com",
      "tiktok.com",
      "bsky.app",
    ],
  },
  {
    name: "Email",
    keywords: ["email", "mail", "inbox", "gmail"],
    appHints: ["mail", "superhuman", "outlook", "spark", "airmail"],
    sites: [
      "mail.google.com",
      "mail.superhuman.com",
      "outlook.live.com",
      "outlook.office.com",
      "outlook.office365.com",
    ],
  },
  {
    name: "Video & Entertainment",
    keywords: ["video", "entertainment", "youtube", "netflix", "streaming", "movies", "tv", "twitch"],
    appHints: ["tv", "netflix", "youtube", "vlc", "iina", "quicktime"],
    sites: [
      "youtube.com",
      "youtu.be",
      "netflix.com",
      "twitch.tv",
      "hulu.com",
      "disneyplus.com",
      "max.com",
      "primevideo.com",
    ],
  },
  {
    name: "Music & Podcasts",
    keywords: ["music", "podcast", "spotify", "audio"],
    appHints: ["spotify", "music", "podcasts", "soundcloud"],
    sites: ["open.spotify.com", "music.youtube.com", "soundcloud.com", "podcasts.apple.com"],
  },
  {
    name: "Shopping",
    keywords: ["shopping", "shop", "amazon", "deals", "buy"],
    appHints: ["amazon", "shop"],
    sites: ["amazon.com", "ebay.com", "etsy.com", "walmart.com", "target.com"],
  },
  {
    name: "AI Chatbots",
    keywords: ["ai", "chatgpt", "llm", "claude", "gemini"],
    appHints: ["chatgpt", "claude", "gemini", "perplexity"],
    sites: ["chatgpt.com", "chat.openai.com", "claude.ai", "gemini.google.com", "perplexity.ai"],
  },
  {
    name: "Gaming",
    keywords: ["gaming", "games", "game", "steam"],
    appHints: ["steam", "games", "epic", "chess"],
    sites: ["store.steampowered.com", "twitch.tv", "chess.com", "epicgames.com"],
  },
  {
    name: "Work Chat & Meetings",
    keywords: ["meeting", "meetings", "calls", "zoom", "standup"],
    appHints: ["zoom", "teams", "slack", "facetime", "granola"],
    sites: ["zoom.us", "meet.google.com", "teams.microsoft.com"],
  },
];

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9+]+/)
    .filter((t) => t.length >= 2 && !["and", "the", "of", "apps", "sites", "websites", "stuff"].includes(t));
}

function titleCase(text: string): string {
  const t = text.trim().slice(0, 60);
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Custom Category";
}

/** Suggest a category from a prompt using the local topic catalog plus installed-app name matching. */
export function suggestCategoryLocally(prompt: string, applications: Application[]): CategorySuggestion {
  const words = tokens(prompt);
  const matched = TOPICS.filter((topic) =>
    words.some((w) =>
      topic.keywords.some((k) => k === w || (w.length >= 4 && k.startsWith(w)) || (k.length >= 4 && w.startsWith(k))),
    ),
  );

  const apps = new Set<string>();
  const sites = new Set<string>();
  const hints = new Set<string>([...words, ...matched.flatMap((m) => m.appHints)]);
  for (const topic of matched) for (const s of topic.sites) sites.add(s);

  for (const app of applications) {
    if (!app.bundleId) continue;
    const name = app.name.toLowerCase();
    for (const hint of hints) {
      if (
        hint.length >= 3 &&
        (name === hint || name.split(/\s+/).includes(hint) || (hint.length >= 5 && name.includes(hint)))
      ) {
        apps.add(app.bundleId);
        break;
      }
    }
  }

  const name = matched.length === 1 ? matched[0].name : titleCase(prompt);
  return { name, apps: [...apps], sites: [...sites], source: "local" };
}

/** Parse an AI JSON reply of the form {"name":..., "apps":[names or bundle ids], "sites":[domains]}. */
export function parseAISuggestion(
  raw: string,
  applications: Application[],
): { name?: string; apps: string[]; sites: string[] } | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(match[0]);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== "object") return null;
  const o = obj as Record<string, unknown>;
  const byBundle = new Map<string, Application>();
  const byName = new Map<string, Application>();
  for (const app of applications) {
    if (!app.bundleId) continue;
    byBundle.set(app.bundleId, app);
    if (!byName.has(app.name.toLowerCase())) byName.set(app.name.toLowerCase(), app);
  }
  const apps: string[] = [];
  if (Array.isArray(o.apps)) {
    for (const a of o.apps) {
      if (typeof a !== "string") continue;
      const hit = byBundle.get(a.trim()) ?? byName.get(a.trim().toLowerCase());
      if (hit?.bundleId && !apps.includes(hit.bundleId)) apps.push(hit.bundleId);
    }
  }
  const sites: string[] = [];
  if (Array.isArray(o.sites)) {
    for (const s of o.sites) {
      if (typeof s !== "string") continue;
      const clean = s
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .replace(/\/+$/, "");
      if (/^[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/.test(clean) && !sites.includes(clean)) sites.push(clean);
    }
  }
  return { name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 120) : undefined, apps, sites };
}

export function mergeSuggestions(
  local: CategorySuggestion,
  ai: { name?: string; apps: string[]; sites: string[] } | null,
): CategorySuggestion {
  if (!ai) return local;
  return {
    name: ai.name ?? local.name,
    apps: [...new Set([...ai.apps, ...local.apps])],
    sites: [...new Set([...ai.sites, ...local.sites])],
    source: "ai+local",
  };
}

export function aiPromptFor(prompt: string, applications: Application[]): string {
  const names = applications
    .map((a) => a.name)
    .filter(Boolean)
    .slice(0, 400);
  return [
    "You build a focus/distraction category for a macOS focus app.",
    "Given the user's description, list the installed macOS apps and websites that belong to it.",
    'Reply with ONLY JSON: {"name": string, "apps": string[], "sites": string[]}.',
    "apps must be chosen ONLY from this installed list, using exact names: " + JSON.stringify(names),
    "sites are domains or domain/path, no scheme, e.g. x.com.",
    "User description: " + prompt,
  ].join("\n");
}
