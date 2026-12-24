export const providers = ["claude", "codex"] as const;
export type Provider = (typeof providers)[number];
export const windows = {
  short: { provider: "claude", name: "5-hour", minutes: 300 },
  weekly: { provider: "claude", name: "Weekly", minutes: 10080 },
  fable: { provider: "claude", name: "Fable", minutes: 10080 },
  gptShort: { provider: "codex", name: "5-hour", minutes: 300 },
  gpt: { provider: "codex", name: "Weekly", minutes: 10080 },
} as const;
export type Key = keyof typeof windows;
export const keys = Object.keys(windows) as Key[];
export const names = { claude: "Claude", codex: "ChatGPT" };
export type Reading = { used: number; at: number; end: number };
export type Readings = Partial<Record<Key, Reading>>;
export type Credits = { count: number; end?: number };
export type Snapshot = { at: number; readings: Readings; credits?: Credits; plan?: string };
export type Source = { snapshot?: Snapshot; attempted: number; issue?: string };
export type State = Partial<Record<Provider, Source>>;
export type Options = Partial<Record<Provider | Key | "claudeFull" | "codexFull", boolean>> & {
  claudeExpiry?: string;
  codexExpiry?: string;
  timeFormat?: "days" | "hours";
  timeZone?: "local" | "plus8";
};
export const interval = 180000;
export const retry = 60000;
export const hour = 3600000;
export const day = 24 * hour;
export const visibleKeys = (p: Options, provider: Provider) =>
  keys.filter((k) => windows[k].provider === provider && p[provider] !== false && p[k] !== false);
export function shouldQuery(p: Options, provider: Provider) {
  if (p[provider] === false) return false;
  return visibleKeys(p, provider).length > 0 || (provider === "codex" && p.codexFull !== false);
}

export function shouldRefresh(source: Source | undefined, now: number) {
  if (!source || now < source.attempted) return true;
  if (now - source.attempted >= (source.issue ? retry : interval)) return true;
  const ends = Object.values(source.snapshot?.readings ?? {}).map((r) => r.end);
  const expiry = source.snapshot?.credits?.end;
  if (expiry) ends.push(expiry);
  return ends.some((t) => t <= now && t > source.attempted);
}

// Never infer account status from a failed request. A successful read replaces
// the entire provider, so a plan change can remove formerly supported windows.
export function reconcile(old: Source | undefined, snapshot: Snapshot | undefined, at: number, issue?: string): Source {
  return snapshot
    ? { attempted: at, snapshot }
    : { attempted: at, snapshot: old?.snapshot, issue: issue || "Usage unavailable" };
}

export function parseDeadline(value?: string) {
  const s = value?.trim();
  if (!s) return;
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(s);
  if (!match) return;
  const [year, mo, d, h, m] = match.slice(1, 6).map(Number);
  if (
    mo < 1 ||
    mo > 12 ||
    d < 1 ||
    d > new Date(Date.UTC(year, mo, 0)).getUTCDate() ||
    h > 23 ||
    m > 59 ||
    Number(match[6] || 0) > 59
  )
    return;
  const end = Date.parse(s.replace(" ", "T"));
  return Number.isFinite(end) ? end : undefined;
}

export type CreditState = "hidden" | "none" | "unknown" | "expired" | "active" | "saved" | "invalid";
export type Credit = { provider: Provider; status: CreditState; count?: number; end?: number };
export function creditFor(provider: Provider, p: Options, source: Source | undefined, now: number): Credit {
  const enabled = p[provider] !== false && (provider === "claude" ? p.claudeFull : p.codexFull) !== false;
  if (!enabled) return { provider, status: "hidden" };
  const input = (provider === "claude" ? p.claudeExpiry : p.codexExpiry)?.trim();
  const saved = parseDeadline(input);
  if (provider === "claude") {
    if (!input) return { provider, status: "hidden" };
    if (saved === undefined) return { provider, status: "invalid" };
    return { provider, status: saved > now ? "saved" : "expired", end: saved };
  }
  const report = source?.snapshot;
  const credit = report?.credits;
  if (!report || source?.issue || !credit || now - report.at > 2 * interval || report.at > now + 1000)
    return { provider, status: "unknown" };
  if (credit.count === 0) return { provider, status: "none", count: 0 };
  // A saved minute can be a conservative cutoff for the same credit only.
  // Do not carry it into a new credit with an unrelated expiry.
  let end = credit.end;
  if (saved !== undefined && (end === undefined ? saved > now : end >= saved && end - saved < 60000)) end = saved;
  return {
    provider,
    status: end !== undefined && end <= now ? "expired" : "active",
    count: credit.count,
    end,
  };
}
export function showCredit(c: Credit, now: number) {
  return (
    c.status === "active" ||
    c.status === "saved" ||
    (c.status === "expired" && c.end !== undefined && now - c.end < hour)
  );
}
const pad = (v: number) => String(v).padStart(2, "0");
export function remaining(end: number, now: number, format: Options["timeFormat"], precise = false) {
  if (end <= now) return precise ? "Expired" : "Recheck";
  if (precise) {
    const seconds = Math.ceil((end - now) / 1000);
    const days = format === "hours" ? 0 : Math.floor(seconds / 86400);
    return (
      (days ? days + "d " : "") +
      [Math.floor(seconds / 3600) - days * 24, Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(":")
    );
  }
  const ms = end - now;
  if (ms >= day) {
    const hours = Math.floor(ms / hour);
    return format === "hours" ? hours + "h" : Math.floor(hours / 24) + "d " + (hours % 24) + "h";
  }
  const minutes = Math.ceil(ms / 60000);
  return (minutes >= 60 ? Math.floor(minutes / 60) + "h " : "") + (minutes % 60) + "m";
}
export function makeZone(p: Options) {
  const tz = p.timeZone === "plus8" ? "Etc/GMT-8" : Intl.DateTimeFormat().resolvedOptions().timeZone;
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const title = new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "shortOffset" });
  return {
    stamp: (n: number) => clock.format(n),
    label: (n: number) => title.formatToParts(n).find((v) => v.type === "timeZoneName")?.value ?? tz,
  };
}
export function active(p: Options, s: State, provider: Provider, now: number) {
  const status = s[provider];
  return visibleKeys(p, provider).flatMap((key) => {
    const r = status?.snapshot?.readings[key];
    if (!r || r.end <= now || r.at > now + 1000) return [];
    return [
      {
        ...r,
        key,
        provider,
        name: windows[key].name,
        stale: Boolean(status?.issue) || now - r.at > 2 * interval,
      },
    ];
  });
}
export type Meter = ReturnType<typeof active>[number];
export function mergedWeeks(rows: Meter[]) {
  return rows.length === 3 && rows[1].key === "weekly" && rows[2].key === "fable" && rows[1].end === rows[2].end;
}
