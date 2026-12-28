// The Ping card: the delay to the internet, its last minute beside the router's, and what got lost. Pure.
import { percent } from "../core/format";
import {
  INTERNET,
  type PingState,
  type PingStats,
  type PingTrack,
  ROUTER,
  answered,
  pingState,
  pingStats,
} from "../core/pings";
import { type Card, type Fact, INNER_W, PAD, card, headline, legend } from "./card";
import { CHART_H, CHART_Y, PARTS_Y } from "./cards";
import type { Scale } from "./scale";
import type { ChartTheme, Level } from "./theme";
import { type Series, timeline } from "./timeline";

export const delay = (ms: number) => `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
const WORD: Record<PingState, string | undefined> = { fine: undefined, losing: "Losing replies", silent: "No answer" };
export const pingLevel = (s: PingStats | undefined): Level => (pingState(s) === "fine" ? "normal" : "high");

/** "13 ms", and the loss once there is any. */
export function pingText(t: PingTrack): string {
  const s = pingStats(t);
  if (t.note) return t.note;
  if (!s) return "Asking";
  if (s.ms === undefined) return "No answer";
  return `${delay(s.ms)}${s.loss ? `, ${percent(Math.max(1, s.loss))} lost` : ""}`;
}

export function pingCard(t: ChartTheme, c: { tracks: PingTrack[]; scale: Scale; lagMs: number }): Card {
  const of = (id: string) => c.tracks.find((x) => x.id === id);
  const [internet, router] = [of(INTERNET), of(ROUTER)];
  const s = pingStats(internet);
  const near = pingStats(router);
  const level = pingLevel(s);
  const word = WORD[pingState(s)];
  const facts: Fact[] = s
    ? [
        { label: "Lost", value: percent(s.loss && Math.max(1, s.loss)) },
        ...(s.jitter === undefined ? [] : [{ label: "Varies by", value: delay(s.jitter) }]),
      ]
    : [];
  const [value, unit] = s?.ms === undefined ? ["–", ""] : delay(s.ms).split(" ");
  const note = internet?.note ?? `Internet, ${internet?.host ?? ""}`;
  // A lost answer leaves a gap, so one line can be several pieces.
  const pieces = (track: PingTrack | undefined, color: string): Series[] =>
    answered(track).map((points) => ({ points, color }));
  const names = [
    { color: t.accent, label: "Internet" },
    ...(router ? [{ color: t.muted, label: `Router${near?.ms === undefined ? "" : ` ${delay(near.ms)}`}` }] : []),
  ];
  return card(
    t,
    PARTS_Y + 14,
    headline(t, { value, unit, note, level, word, facts }) + legend(t, PAD, PARTS_Y, names),
    `Ping: ${note}, ${s?.ms === undefined ? "no answer yet" : delay(s.ms)}${word ? `, ${word.toLowerCase()}` : ""}.${facts
      .map((x) => ` ${x.label} ${x.value}.`)
      .join("")}${router ? ` Router ${pingText(router)}.` : ""}`,
    timeline(t, PAD, CHART_Y, INNER_W, CHART_H, [...pieces(router, t.muted), ...pieces(internet, t.accent)], {
      id: "tl",
      windowMs: 60_000,
      startLabel: "1 minute ago",
      lagMs: c.lagMs,
      max: (now) => c.scale.at(now),
      settled: (now) => c.scale.settled(now),
      marks: [1, 0.5].map((part) => ({ value: c.scale.top * part, label: `${Math.round(c.scale.top * part)} ms` })),
    }),
  );
}
