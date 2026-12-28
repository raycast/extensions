import { Color, LocalStorage } from "@raycast/api";

export type StoreItem = { id: number; name: string; tiny_image: string };

// Changes a game list kept in LocalStorage and returns the saved result; rejects when saving fails.
// Changes run one at a time and start from the saved list, so quick pin/unpin presses don't undo each other.
let lastChange: Promise<unknown> = Promise.resolve();
export function changeGames(key: string, change: (games: StoreItem[]) => StoreItem[]): Promise<StoreItem[]> {
  const result = lastChange.then(async () => {
    const next = change(JSON.parse((await LocalStorage.getItem<string>(key)) ?? "[]"));
    await LocalStorage.setItem(key, JSON.stringify(next));
    return next;
  });
  lastChange = result.catch(() => {});
  return result;
}

export type PlayersResponse = { response: { player_count?: number } };

// Steam caches this answer for 15 minutes per address; `t` (the current minute) gets past it at most once a minute.
// A per-call timestamp would change useFetch's URL on every render and refetch forever.
export const playersUrl = (appid: number) =>
  `https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${appid}&t=${Math.floor(Date.now() / 60_000)}`;

export const noCountTooltip = "Steam has no player count for this, or couldn't be reached";

// Without a limit, one stalled request would keep the whole widget loading until Raycast gives up on it.
const timeout = () => AbortSignal.timeout(10_000);

// Undefined for apps without player stats, which Steam answers with 404; throws on any other failure.
export async function fetchCount(appid: number) {
  const res = await fetch(playersUrl(appid), { signal: timeout() });
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`Steam answered with error ${res.status}`);
  return ((await res.json()) as PlayersResponse).response.player_count;
}

// Sorts the most played game first and games without a count last.
export const byPlayers = (a: { count?: number }, b: { count?: number }) => (b.count ?? -1) - (a.count ?? -1);

export const steamDbUrl = (appid: number) => `https://steamdb.info/app/${appid}/charts/`;

// Steam's square community icon for a game, or undefined when Steam has none.
// Saved after the first lookup ("" for none), since a game's icon rarely changes.
export async function communityIconUrl(appid: number): Promise<string | undefined> {
  const saved = await LocalStorage.getItem<string>(`icon-${appid}`);
  if (saved !== undefined) return saved || undefined;
  const input = {
    ids: [{ appid }],
    context: { language: "english", country_code: "US" },
    data_request: { include_assets: true },
  };
  const res = await fetch(
    `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
    { signal: timeout() },
  );
  if (!res.ok) return undefined; // not saved, so it's tried again next time
  const json = (await res.json()) as { response?: { store_items?: { assets?: { community_icon?: string } }[] } };
  const hash = json.response?.store_items?.[0]?.assets?.community_icon;
  const url = hash ? `https://cdn.akamai.steamstatic.com/steamcommunity/public/images/apps/${appid}/${hash}.jpg` : "";
  await LocalStorage.setItem(`icon-${appid}`, url);
  return url || undefined;
}

// Saved readings per game as [time, count] pairs, oldest first (see recordCount).
export type History = [number, number][];
export const historyKey = (appid: number) => `history-${appid}`;

const last48h = (history: History | undefined) =>
  (history ?? []).filter(([time]) => time >= Date.now() - 48 * 3_600_000);
const highest = (readings: History) => readings.reduce((a, b) => (b[1] > a[1] ? b : a));
const at = (time: number) =>
  new Date(time).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });

// How far back the readings go, e.g. "48h", or less while they are still building up.
const span = (readings: History) => `${Math.max(1, Math.round((Date.now() - readings[0][0]) / 3_600_000))}h`;
const peakText = (readings: History) => {
  const [time, peak] = highest(readings);
  return `Highest saved in ${span(readings)}: ${peak.toLocaleString()} (at ${at(time)})`;
};

// Hover text of the count; the peak is left out with too few readings (same minimum as the peak arrow).
export function countTooltip(history: History | undefined) {
  const recent = last48h(history);
  return recent.length < 12 ? "Players right now" : `Players right now. ${peakText(recent)}`;
}

// Green up / red down arrow for how `count` compares with the average of the readings saved in the
// last 48 hours, a grey dash when it is within 1% of it, nothing without a count.
// Near or above the 48h peak it is a gold arrow up to a line, near or below the 48h low a dark red arrow down to a line.
// `color` matches the arrow, for colouring the count itself.
export function trendAccessory(count: number | undefined, history: History | undefined) {
  if (count === undefined) return undefined;
  const recent = last48h(history);
  if (recent.length === 0)
    return {
      icon: "trend-same.svg",
      tooltip:
        "No readings in the last 48 hours. Pinned and recent games are saved every 10 minutes once Record Player Counts is on",
      color: Color.SecondaryText,
    };
  const avg = recent.reduce((sum, [, c]) => sum + c, 0) / recent.length;
  const basis = `${span(recent)} average of ${Math.round(avg).toLocaleString()} (${recent.length} readings)`;
  const diff = count - avg;
  // Needs about 2 hours of readings, or the first few would always count as the peak and the low.
  if (recent.length >= 12) {
    const [peakTime, peak] = highest(recent);
    const [lowTime, low] = recent.reduce((a, b) => (b[1] < a[1] ? b : a));
    // Under a 10% range the 5% bands overlap and every count would look "near the peak".
    const wide = low < peak * 0.9;
    if (wide && count >= peak * 0.95)
      return {
        icon: "trend-peak.svg",
        tooltip: `${count >= peak ? "At or above" : "Near"} the ${span(recent)} peak of ${peak.toLocaleString()} (at ${at(peakTime)}). ${basis}`,
        color: "#D4AF37",
      };
    if (wide && count <= low * 1.05)
      return {
        icon: "trend-low.svg",
        tooltip: `${count <= low ? "At or below" : "Near"} the ${span(recent)} low of ${low.toLocaleString()} (at ${at(lowTime)}). ${peakText(recent)}. ${basis}`,
        // Plain dark red is unreadable on Raycast's dark background.
        color: { light: "#8B0000", dark: "#E04848" },
      };
  }
  if (Math.abs(diff) <= avg * 0.01)
    return { icon: "trend-same.svg", tooltip: `About the same as the ${basis}`, color: Color.SecondaryText };
  const up = diff > 0;
  const pct = avg > 0 ? ` (${Math.round((Math.abs(diff) / avg) * 100)}%)` : "";
  return {
    // Boxed icons from assets/: accessories can't have a background of their own.
    icon: up ? "trend-up.svg" : "trend-down.svg",
    tooltip: `${Math.round(Math.abs(diff)).toLocaleString()}${pct} ${up ? "above" : "below"} the ${basis}`,
    color: up ? Color.Green : Color.Red,
  };
}

// Count history per game as [time, count] pairs: the last 48 hours at one reading per 10 minutes.
export async function recordCount(appid: number, count: number) {
  const key = historyKey(appid);
  const history: History = JSON.parse((await LocalStorage.getItem<string>(key)) ?? "[]");
  history.push([Date.now(), count]);
  await LocalStorage.setItem(key, JSON.stringify(history.slice(-288)));
}
