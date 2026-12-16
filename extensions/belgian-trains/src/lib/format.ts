import { canceledAt, expectedTime, hasWalk, transferCount } from "./journey";
import type { Connection, Language } from "./types";

const TIME_ZONE = "Europe/Brussels";
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const day = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, weekday: "short", day: "numeric", month: "short" });

export function formatTime(seconds: number): string {
  return clock.format(new Date(seconds * 1000));
}

export function formatDay(seconds: number): string {
  return day.format(new Date(seconds * 1000));
}

export function isSameDay(a: number, b: number): boolean {
  return formatDay(a) === formatDay(b);
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(0, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/** Text for a positive delay, otherwise undefined. */
export function formatDelay(seconds: number): string | undefined {
  if (seconds <= 0) return undefined;
  return `+${Math.max(1, Math.round(seconds / 60))} min`;
}

export function formatPlatform(platform: string, changed: boolean): string {
  return changed ? `Platform ${platform} (changed)` : `Platform ${platform}`;
}

export function formatTransfers(connection: Connection): string {
  const count = transferCount(connection);
  const label = count === 0 ? "Direct" : count === 1 ? "1 transfer" : `${count} transfers`;
  return hasWalk(connection) ? `${label}, includes walk` : label;
}

/** The official SNCB/NMBS landing page. No route-prefilled URL is documented. */
export function plannerUrl(language: Language): string {
  return `https://www.belgiantrain.be/${language}`;
}

function eventText(time: number, delay: number, platform: string, changed: boolean): string {
  const late = formatDelay(delay);
  const timing = late ? `${formatTime(time)} ${late}, expected ${formatTime(time + delay)}` : formatTime(time);
  return `${timing}, ${formatPlatform(platform, changed)}`;
}

export function tripSummary(connection: Connection): string {
  const { departure, arrival } = connection;
  const lines = [
    `${departure.station} → ${arrival.station}, ${formatDay(expectedTime(departure))}`,
    `${formatDuration(connection.duration)}, ${formatTransfers(connection)}`,
  ];
  const canceled = canceledAt(connection);
  if (canceled.length > 0) lines.push(`CANCELED at ${canceled.join(", ")}`);

  connection.legs.forEach((leg, index) => {
    const { from, to } = leg;
    const wait = connection.transfers[index - 1];
    if (wait) lines.push(`Change at ${wait.station} (${formatDuration(wait.seconds)})`);
    if (leg.walking) {
      lines.push(`Walk: ${from.station} → ${to.station}`);
      return;
    }
    lines.push(
      `${from.vehicle}: ${from.station} ${eventText(from.time, from.delay, from.platform, from.platformChanged)}` +
        `${from.canceled ? " (canceled)" : ""} → ${to.station} ` +
        `${eventText(to.time, to.delay, to.platform, to.platformChanged)}${to.canceled ? " (canceled)" : ""}`,
    );
  });
  return lines.join("\n");
}
