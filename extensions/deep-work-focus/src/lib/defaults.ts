import { resolveTheme } from "./art-themes.ts";
import type { Art, ArtIntervalSec, Catalog, Category, Config, ExtensionPreferences, Preset } from "./types.ts";

export const DURATION_PRESET_MINUTES = [15, 20, 25, 45, 60, 90, 150] as const;

export const BUILTIN_CATEGORIES: Category[] = [
  {
    id: "social",
    name: "Social Media",
    builtin: true,
    apps: [
      "com.twitter.twitter-mac",
      "com.atebits.Tweetie2",
      "com.linkedin.LinkedIn",
      "com.facebook.archon",
      "com.burbn.instagram",
      "com.reddit.Reddit",
    ],
    sites: [
      "x.com",
      "twitter.com",
      "linkedin.com",
      "reddit.com",
      "instagram.com",
      "facebook.com",
      "threads.net",
      "bsky.app",
      "tiktok.com",
    ],
  },
  {
    id: "messaging",
    name: "Messaging",
    builtin: true,
    apps: [
      "com.tinyspeck.slackmacgap",
      "com.automattic.beeper.desktop",
      "com.apple.MobileSMS",
      "net.whatsapp.WhatsApp",
      "ru.keepcoder.Telegram",
      "com.hnc.Discord",
      "org.whispersystems.signal-desktop",
      "com.microsoft.teams2",
      "com.microsoft.teams",
      "com.facebook.archon.developerID",
    ],
    sites: [
      "slack.com",
      "app.beeper.com",
      "discord.com",
      "web.whatsapp.com",
      "web.telegram.org",
      "messenger.com",
      "teams.microsoft.com",
    ],
  },
  {
    id: "email",
    name: "Email",
    builtin: true,
    apps: [
      "com.superhuman.electron",
      "com.apple.mail",
      "app.localmail.v1",
      "com.microsoft.Outlook",
      "com.mimestream.Mimestream",
      "com.readdle.smartemail-Mac",
      "org.mozilla.thunderbird",
      "com.airmailapp.Airmail",
    ],
    sites: ["mail.google.com", "mail.superhuman.com", "outlook.live.com", "outlook.office.com"],
  },
  {
    id: "news",
    name: "News",
    builtin: true,
    apps: [
      "com.apple.news",
      "com.apple.stocks",
      "com.newscraft.NetNewsWire",
      "com.reederapp.rkit2.mac",
      "com.reederapp.5.macOS",
    ],
    sites: ["nytimes.com", "cnn.com", "bbc.com", "news.google.com"],
  },
  {
    id: "video",
    name: "Video & Entertainment",
    builtin: true,
    apps: [
      "com.apple.TV",
      "com.apple.Music",
      "com.apple.podcasts",
      "com.spotify.client",
      "tv.twitch.desktop",
      "org.videolan.vlc",
      "com.colliderli.iina",
    ],
    sites: ["youtube.com", "youtu.be", "netflix.com", "twitch.tv"],
  },
  {
    id: "shopping",
    name: "Shopping",
    builtin: true,
    apps: ["com.amazon.Amazon", "com.amazon.aiv.AIVApp"],
    sites: ["amazon.com", "ebay.com", "etsy.com", "walmart.com"],
  },
];

export const SEED_PRESETS: Preset[] = [
  {
    id: "morning-journal-20m",
    name: "Morning Journal — 20m",
    config: {
      goal: "Morning Journal",
      durationMin: 20,
      mode: "block",
      apps: [],
      sites: [],
      categoryIds: ["social", "messaging", "email", "news", "video"],
      curtain: true,
    },
  },
  {
    id: "deep-work-150m",
    name: "Deep Work — 150m",
    config: {
      goal: "Deep Work",
      durationMin: 150,
      mode: "block",
      apps: [],
      sites: [],
      categoryIds: ["social", "messaging", "email", "news", "video"],
      curtain: false,
    },
  },
];

export function defaultConfig(): Config {
  return {
    goal: "Focus",
    durationMin: 25,
    mode: "block",
    apps: [],
    sites: [],
    categoryIds: [],
    curtain: false,
  };
}

export function defaultCatalog(): Catalog {
  return {
    v: 1,
    rev: 1,
    categories: BUILTIN_CATEGORIES.map((c) => ({ ...c, apps: [...c.apps], sites: [...c.sites] })),
    presets: SEED_PRESETS.map((p) => ({
      ...p,
      config: {
        ...p.config,
        apps: [...p.config.apps],
        sites: [...p.config.sites],
        categoryIds: [...p.config.categoryIds],
      },
    })),
    hooks: [],
  };
}

export function artFromPreferences(prefs: ExtensionPreferences, saved?: Art): Art {
  const folder = prefs.artFolder?.trim() ? prefs.artFolder.trim() : null;
  const museum = prefs.museumArt ?? true;
  const parsedInterval = saved?.intervalSec ?? Number(prefs.artInterval ?? "300");
  const intervalSec: ArtIntervalSec =
    parsedInterval === 60 || parsedInterval === 180 || parsedInterval === 300 || parsedInterval === 600
      ? parsedInterval
      : 300;
  const themeChoice = (prefs.artTheme ?? "").trim();
  // Presets and repeated sessions can override presentation, never the current image sources.
  const theme = saved?.theme ?? resolveTheme(themeChoice, prefs.artPrompt ?? "");
  return { folder, museum, intervalSec, theme };
}
