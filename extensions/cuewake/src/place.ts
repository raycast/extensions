import sites from "./sites.json";

export type App = { name: string; path: string; bundleId?: string };

export type Place = { kind: "app"; name: string; path: string } | { kind: "site"; name: string; host: string };

/** Same site names Cuewake knows, with their Arabic and other spellings, copied from SandboxLeaveItThereSites.swift. */
export const knownSites = sites as Record<string, string>;

function hostOf(text: string): string | undefined {
  if (!/^([a-z]+:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text)) return undefined;
  try {
    return new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

/**
 * Finishes what was typed in Where: "fram" → Framer, "yt" → youtube.com, "vs" → Visual Studio Code.
 * Exact names first, then names that start with it, then words that start with it. Shorter names win ties.
 * Nothing found: undefined, and the text is sent as typed so Cuewake can still look for a folder or file.
 */
export function rankPlaces(typed: string, apps: App[], limit = 8): Place[] {
  const wanted = typed
    .trim()
    .toLowerCase()
    .replace(/^the\s+/, "");
  if (!wanted) return [];
  const host = hostOf(wanted);
  if (host) return [{ kind: "site", name: host, host }];
  const rank = (name: string) => {
    const lower = name.toLowerCase();
    if (lower === wanted) return 0;
    if (lower.startsWith(wanted)) return 1;
    if (lower.split(/\s+/).some((word) => word.startsWith(wanted))) return 2;
    const initials = lower
      .split(/\s+/)
      .map((word) => word[0])
      .join("");
    if (wanted.length >= 2 && initials.startsWith(wanted)) return 3;
    return undefined;
  };
  const candidates: { place: Place; rank: number; length: number }[] = [];
  for (const app of apps) {
    const r = rank(app.name);
    if (r !== undefined)
      candidates.push({ place: { kind: "app", name: app.name, path: app.path }, rank: r, length: app.name.length });
  }
  const seenHosts = new Set<string>();
  for (const [name, siteHost] of Object.entries(knownSites)) {
    const r = rank(name);
    // Sites rank just after apps with the same kind of match, so "fig" stays Figma the app.
    if (r !== undefined)
      candidates.push({ place: { kind: "site", name, host: siteHost }, rank: r + 0.5, length: name.length });
  }
  return candidates
    .sort((a, b) => a.rank - b.rank || a.length - b.length)
    .filter(({ place }) => place.kind === "app" || (!seenHosts.has(place.host) && seenHosts.add(place.host)))
    .slice(0, limit)
    .map(({ place }) => place);
}

/**
 * Finishes a typed place: "fram" → Framer, "yt" → youtube.com, "vs" → Visual Studio Code.
 * Nothing found: undefined, and the text is sent as typed so Cuewake can still look for a folder or file.
 */
export function resolvePlace(typed: string, apps: App[]): Place | undefined {
  return rankPlaces(typed, apps, 1)[0];
}

/**
 * True when the cue already names its place the notch way, in any language Cuewake
 * reads: "when I open Figma, …", "لما أفتح يوتيوب، …", "ketika saya membuka YouTube, …",
 * "YouTubeを開いたら…", "打开YouTube时…". Cuewake does the exact parsing; this only
 * decides whether to skip the place picker.
 */
const NAMED_PLACE: RegExp[] = [
  // English
  /^\s*(?:the\s+)?(?:when(?:ever)?|if|once|after|as\s+soon\s+as|next\s+time|every\s*time|each\s+time)\s+(?:i|we|you)(?:'m|\s+am|\s+get|\s+go|\s+open|\s+launch|\s+start|\s+use|\s+visit|\s+switch|\s+return|\s+come\s+back|\s+head|\s+am)\b/i,
  /^\s*(?:up)?on\s+(?:opening|launching|visiting)\s+\S/i,
  // Arabic, standard and Gulf
  /^\s*(?:(?:في\s+)?المر[ةه]\s+الجاي[ةه]\s+)?(?:عندما|عند\s*ما|لما|لمن|[إا]ذا|[أا]ول\s+ما|كلما|كل\s+ما|متى\s+ما|متى|بعد\s+ما|وقت\s+ما|لا|ليا)\s+(?:[أا]نا\s+)?(?:[أات]?(?:فتح|دخل|شغل|روح|رجع|ستخدم|زور|تصفح|شوف)|فتحت|دخلت|شغلت|رحت|رجعت|استخدمت|زرت|شفت)/,
  /^\s*(?:عند|بعد)\s+(?:فتح|تشغيل|دخول|استخدام)\s+\S/,
  // Spanish
  /^\s*(?:cuando|si|en\s+cuanto|(?:la\s+)?pr[oó]xima(?:\s+vez)?\s+que|cada\s+vez\s+que)\s+(?:yo\s+|t[uú]\s+)?(?:abr|entr|vuelv|regres|us|visit|inici|vay|est)\p{L}*/iu,
  /^\s*(?:al|despu[eé]s\s+de)\s+(?:abrir|entrar|volver|usar|visitar|iniciar)\b/i,
  // French
  /^\s*(?:quand|lorsque|si|d[eè]s\s+que|(?:la\s+)?prochaine\s+fois\s+que|chaque\s+fois\s+que)\s+(?:j'\s*|j’\s*|je\s+|tu\s+|on\s+)\S/i,
  /^\s*(?:en\s+ouvrant|[aà]\s+l['’]ouverture\s+de|en\s+arrivant\s+sur)\s+\S/i,
  // German
  /^\s*(?:(?:das\s+)?n[aä]chste[sn]?\s+mal,?\s+)?(?:wenn|sobald|immer\s+wenn|falls|nachdem)\s+(?:ich|du|wir)\s+\S/i,
  /^\s*(?:beim|nach\s+dem)\s+(?:[oö]ffnen|starten|aufrufen)\s+von\s+\S/i,
  // Indonesian, formal and casual
  /^\s*(?:(?:nanti|besok)\s+)?(?:ketika|saat|sewaktu|waktu|pas|kalau|kalo|klo|jika|bila|begitu|setelah|setiap\s+kali|tiap\s+kali|lain\s+kali)(?:\s+(?:saya|aku|gue|gw|kamu|kita|kami))?\s+(?:(?:sudah|udah|lagi|mau)\s+)?(?:mem?buka|buka|bukak|menjalankan|jalankan|masuk|memakai|pakai|pake|menggunakan|mengunjungi|kunjungi|kembali|balik|sampai|ada|berada)\b/i,
  // Japanese: the clause comes first, "YouTubeを開いたら投稿する"
  /^\s*\S+?(?:を|に|へ|で)?(?:開いたら|開いた時|開いたとき|開く時|開くとき|ひらいたら|起動したら|起動した時|立ち上げたら|使ったら|使う時|見たら|行ったら|戻ったら|アクセスしたら|ログインしたら)/,
  // Chinese, simplified and traditional
  /^\s*(?:下次|下一次|每次|每當|每当|当|當|等|只要|一旦)?我?(?:再次|再|一)?(?:打开|打開|开启|開啟|启动|啟動|进入|進入|访问|訪問|回到|登录|登入)\S+?(?:的时候|的時候|时|時|之后|之後|后|後|就)/,
];

export function namesItsPlace(text: string): boolean {
  return NAMED_PLACE.some((pattern) => pattern.test(text));
}

/** Worded the way the notch understands: "when I open Framer, post". */
export function cueFor(cue: string, place: Place | string | undefined): string {
  const text = cue.trim();
  if (!place) return text;
  const name = typeof place === "string" ? place.trim() : place.kind === "app" ? place.name : place.host;
  return name ? `when I open ${name}, ${text}` : text;
}
