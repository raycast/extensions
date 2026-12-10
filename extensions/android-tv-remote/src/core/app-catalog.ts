import { CAST_APP_IDS } from "../protocols/cast-v2/cast-client";

export type AppCategory = "Streaming" | "Music & Audio" | "Live & Sports" | "Home Media" | "Tools & Gaming";

export interface TvAppDefinition {
  id: string;
  name: string;
  packageId: string;
  legacyPackageIds?: string[];
  category: AppCategory;
  /** Zero-ADB URI sent via RemoteAppLinkLaunchRequest (field 90) */
  appLinkUri: string;
  /** Optional Google Cast Receiver App ID fallback */
  castAppId?: string;
  /** Luminous 3-stop gradient [topLeft, mid, bottomRight] + glow color */
  bannerColors: [string, string, string];
  badgeText: string;
  keywords: string[];
}

export const CURATED_TV_APPS: TvAppDefinition[] = [
  {
    id: "youtube",
    name: "YouTube",
    packageId: "com.google.android.youtube.tv",
    category: "Streaming",
    appLinkUri: "vnd.youtube://",
    castAppId: CAST_APP_IDS.YOUTUBE,
    bannerColors: ["#FF2E38", "#DC1420", "#7F0912"],
    badgeText: "▶ YT",
    keywords: ["video", "google", "watch", "shorts"],
  },
  {
    id: "smarttube",
    name: "SmartTube",
    packageId: "org.smarttube.stable",
    legacyPackageIds: [
      "org.smarttube.beta",
      "com.teamsmart.videomanager.tv",
      "com.liskovsoft.smarttubetv.beta",
      "com.liskovsoft.smarttubetv",
    ],
    category: "Streaming",
    appLinkUri: "vnd.youtube.launch://",
    bannerColors: ["#FB7185", "#E11D48", "#312E81"],
    badgeText: "▶ ST",
    keywords: ["youtube", "adblock", "sponsorblock"],
  },
  {
    id: "netflix",
    name: "Netflix",
    packageId: "com.netflix.ninja",
    category: "Streaming",
    appLinkUri: "nflx://www.netflix.com/Browse",
    castAppId: CAST_APP_IDS.NETFLIX,
    bannerColors: ["#FF1E2D", "#B90913", "#3B0409"],
    badgeText: "N",
    keywords: ["movies", "series", "shows"],
  },
  {
    id: "prime-video",
    name: "Prime Video",
    packageId: "com.amazon.amazonvideo.livingroom",
    category: "Streaming",
    appLinkUri: "https://app.primevideo.com",
    castAppId: CAST_APP_IDS.PRIME_VIDEO,
    bannerColors: ["#38BDF8", "#0284C7", "#0F294A"],
    badgeText: "PRIME",
    keywords: ["amazon", "prime", "movies"],
  },
  {
    id: "disney-plus",
    name: "Disney+",
    packageId: "com.disney.disneyplus",
    category: "Streaming",
    appLinkUri: "https://www.disneyplus.com",
    castAppId: CAST_APP_IDS.DISNEY_PLUS,
    bannerColors: ["#3B82F6", "#1D4ED8", "#171554"],
    badgeText: "D+",
    keywords: ["marvel", "pixar", "star wars", "disney"],
  },
  {
    id: "jiohotstar",
    name: "JioHotstar",
    packageId: "in.startv.hotstar.dplus.tv",
    legacyPackageIds: ["in.startv.hotstartvonly", "in.startv.hotstar", "com.jio.media.stb.ondemand"],
    category: "Streaming",
    appLinkUri: "https://www.hotstar.com",
    bannerColors: ["#8B5CF6", "#4F46E5", "#1E1B4B"],
    badgeText: "★ JH",
    keywords: ["hotstar", "jio", "jiocinema", "cricket", "india", "disney"],
  },
  {
    id: "apple-tv",
    name: "Apple TV",
    packageId: "com.apple.atve.androidtv.appletv",
    category: "Streaming",
    appLinkUri: "https://tv.apple.com",
    bannerColors: ["#64748B", "#334155", "#0F172A"],
    badgeText: "tv+",
    keywords: ["apple", "originals", "movies"],
  },
  {
    id: "max",
    name: "Max",
    packageId: "com.wbd.stream",
    category: "Streaming",
    appLinkUri: "https://play.max.com",
    bannerColors: ["#4F46E5", "#2563EB", "#0F174A"],
    badgeText: "MAX",
    keywords: ["hbo", "warner", "movies"],
  },
  {
    id: "hulu",
    name: "Hulu",
    packageId: "com.hulu.livingroomplus",
    legacyPackageIds: ["com.hulu.plus"],
    category: "Streaming",
    appLinkUri: "https://www.hulu.com",
    bannerColors: ["#34D399", "#059669", "#064E3B"],
    badgeText: "HULU",
    keywords: ["tv", "shows", "fx"],
  },
  {
    id: "peacock",
    name: "Peacock",
    packageId: "com.peacocktv.peacockandroid",
    category: "Streaming",
    appLinkUri: "https://www.peacocktv.com",
    bannerColors: ["#F59E0B", "#EC4899", "#4C1D95"],
    badgeText: "PCK",
    keywords: ["nbc", "sports", "movies"],
  },
  {
    id: "spotify",
    name: "Spotify",
    packageId: "com.spotify.tv.android",
    category: "Music & Audio",
    appLinkUri: "spotify://",
    castAppId: CAST_APP_IDS.SPOTIFY,
    bannerColors: ["#22C55E", "#15803D", "#064E3B"],
    badgeText: "♫ SP",
    keywords: ["music", "podcasts", "audio"],
  },
  {
    id: "youtube-music",
    name: "YouTube Music",
    packageId: "com.google.android.youtube.tvmusic",
    category: "Music & Audio",
    appLinkUri: "https://music.youtube.com",
    castAppId: CAST_APP_IDS.YOUTUBE,
    bannerColors: ["#F43F5E", "#BE123C", "#4C0519"],
    badgeText: "♫ YTM",
    keywords: ["music", "songs", "audio"],
  },
  {
    id: "tidal",
    name: "TIDAL",
    packageId: "com.aspiro.tidal",
    category: "Music & Audio",
    appLinkUri: "https://tidal.com",
    bannerColors: ["#2DD4BF", "#0F766E", "#111827"],
    badgeText: "TIDAL",
    keywords: ["lossless", "hifi", "music"],
  },
  {
    id: "twitch",
    name: "Twitch",
    packageId: "tv.twitch.android.app",
    category: "Live & Sports",
    appLinkUri: "twitch://home",
    bannerColors: ["#A855F7", "#7E22CE", "#3B0764"],
    badgeText: "TW",
    keywords: ["live", "gaming", "streams"],
  },
  {
    id: "youtube-tv",
    name: "YouTube TV",
    packageId: "com.google.android.youtube.tvunplugged",
    category: "Live & Sports",
    appLinkUri: "https://tv.youtube.com",
    bannerColors: ["#EF4444", "#B91C1C", "#1E293B"],
    badgeText: "LIVE",
    keywords: ["live", "cable", "sports", "news"],
  },
  {
    id: "plex",
    name: "Plex",
    packageId: "com.plexapp.android",
    category: "Home Media",
    appLinkUri: "plex://",
    castAppId: CAST_APP_IDS.PLEX,
    bannerColors: ["#FBBF24", "#D97706", "#451A03"],
    badgeText: "PLEX",
    keywords: ["local", "nas", "movies", "server"],
  },
  {
    id: "jellyfin",
    name: "Jellyfin",
    packageId: "org.jellyfin.androidtv",
    category: "Home Media",
    appLinkUri: "https://jellyfin.org",
    bannerColors: ["#38BDF8", "#8B5CF6", "#31105F"],
    badgeText: "JF",
    keywords: ["media", "selfhosted", "server"],
  },
  {
    id: "vlc",
    name: "VLC",
    packageId: "org.videolan.vlc",
    category: "Home Media",
    appLinkUri: "vlc://",
    bannerColors: ["#FB923C", "#EA580C", "#7C2D12"],
    badgeText: "VLC",
    keywords: ["mkv", "stream", "network", "video"],
  },
  {
    id: "kodi",
    name: "Kodi",
    packageId: "org.xbmc.kodi",
    category: "Home Media",
    appLinkUri: "kodi://",
    bannerColors: ["#38BDF8", "#0284C7", "#0C4A6E"],
    badgeText: "KODI",
    keywords: ["htpc", "addons", "home theater"],
  },
  {
    id: "steam-link",
    name: "Steam Link",
    packageId: "com.valvesoftware.steamlink",
    category: "Tools & Gaming",
    appLinkUri: "steamlink://",
    bannerColors: ["#38BDF8", "#1D4ED8", "#1E293B"],
    badgeText: "STEAM",
    keywords: ["pc", "gaming", "valve"],
  },
  {
    id: "play-store",
    name: "Play Store",
    packageId: "com.android.vending",
    category: "Tools & Gaming",
    appLinkUri: "market://details?id=com.google.android.youtube.tv",
    bannerColors: ["#34D399", "#3B82F6", "#1D4ED8"],
    badgeText: "PLAY",
    keywords: ["install", "apps", "store", "updates"],
  },
];

const VIVID_JEWEL_PALETTES: Array<[string, string, string]> = [
  ["#F43F5E", "#E11D48", "#4C0519"],
  ["#3B82F6", "#2563EB", "#172554"],
  ["#10B981", "#059669", "#064E3B"],
  ["#A855F7", "#7C3AED", "#2E1065"],
  ["#F59E0B", "#D97706", "#451A03"],
  ["#06B6D4", "#0284C7", "#0C4A6E"],
  ["#EC4899", "#DB2777", "#500724"],
  ["#6366F1", "#4F46E5", "#1E1B4B"],
];

export function paletteForPackage(packageId: string): [string, string, string] {
  const known = CURATED_TV_APPS.find(
    (a) => a.packageId === packageId || (a.legacyPackageIds && a.legacyPackageIds.includes(packageId))
  );
  if (known) return known.bannerColors;

  let hash = 0;
  for (let i = 0; i < packageId.length; i++) {
    hash = (hash * 31 + packageId.charCodeAt(i)) >>> 0;
  }
  return VIVID_JEWEL_PALETTES[hash % VIVID_JEWEL_PALETTES.length];
}

export function findExactApp(query: string): TvAppDefinition | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  return CURATED_TV_APPS.find(
    (a) =>
      a.id === q ||
      a.name.toLowerCase() === q ||
      a.packageId.toLowerCase() === q ||
      Boolean(a.legacyPackageIds?.some((p) => p.toLowerCase() === q))
  );
}

export function findAppByNameOrId(query: string): TvAppDefinition | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  return (
    findExactApp(q) ??
    CURATED_TV_APPS.find(
      (a) => a.name.toLowerCase().includes(q) || q.includes(a.name.toLowerCase()) || a.keywords.some((k) => k === q)
    )
  );
}

export function resolvePackageDisplayName(packageId: string | undefined): string | undefined {
  if (!packageId) return undefined;
  const app = CURATED_TV_APPS.find(
    (a) => a.packageId === packageId || (a.legacyPackageIds && a.legacyPackageIds.includes(packageId))
  );
  if (app) return app.name;
  if (packageId.includes("launcher")) return "Google TV Home";
  if (packageId.includes("settings")) return "TV Settings";
  const tail = packageId.split(".").pop();
  return tail ? tail.charAt(0).toUpperCase() + tail.slice(1) : packageId;
}

function escapeXml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function truncateCardTitle(name: string): string {
  return name.length > 20 ? `${name.slice(0, 19)}…` : name;
}

/**
 * Generates a vivid, luminous 16:9 Cinema/Leanback TV App Card SVG.
 * Supports optional inline `iconDataUri` (`data:image/png;base64,...`) so scanned TV apps
 * display their REAL official app icon inside a rich widescreen card!
 */
export function generateAppBannerDataUri(app: {
  name: string;
  bannerColors: [string, string, string];
  badgeText?: string;
  iconDataUri?: string;
}): string {
  const [c1, c2, c3] = app.bannerColors;
  const badge = (app.badgeText || app.name.slice(0, 3)).toUpperCase();
  const title = truncateCardTitle(app.name);

  const topLeftGraphic = app.iconDataUri
    ? `<defs>
        <clipPath id="icClip"><rect x="34" y="30" width="78" height="78" rx="18"/></clipPath>
       </defs>
       <rect x="32" y="28" width="82" height="82" rx="20" fill="#FFFFFF" fill-opacity="0.22"/>
       <image href="${app.iconDataUri}" x="34" y="30" width="78" height="78" preserveAspectRatio="xMidYMid slice" clip-path="url(#icClip)"/>`
    : `<rect x="34" y="32" width="96" height="46" rx="14" fill="#FFFFFF" fill-opacity="0.18" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="1.5"/>
       <text x="82" y="62" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Helvetica Neue, sans-serif" font-size="20" font-weight="800" fill="#FFFFFF" letter-spacing="0.8">${escapeXml(badge)}</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270" viewBox="0 0 480 270">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${escapeXml(c1)}"/>
      <stop offset="52%" stop-color="${escapeXml(c2)}"/>
      <stop offset="100%" stop-color="${escapeXml(c3)}"/>
    </linearGradient>
    <radialGradient id="glow" cx="85%" cy="18%" r="65%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="480" height="270" rx="28" fill="url(#bg)"/>
  <rect width="480" height="270" rx="28" fill="url(#glow)"/>
  <circle cx="420" cy="44" r="115" fill="#FFFFFF" fill-opacity="0.09"/>
  <circle cx="380" cy="240" r="90" fill="#000000" fill-opacity="0.14"/>
  <rect x="2" y="2" width="476" height="266" rx="26" fill="none" stroke="#FFFFFF" stroke-opacity="0.26" stroke-width="3"/>
  ${topLeftGraphic}
  <text x="36" y="226" font-family="-apple-system, BlinkMacSystemFont, Helvetica Neue, sans-serif" font-size="33" font-weight="800" fill="#FFFFFF" letter-spacing="-0.4">${escapeXml(title)}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
