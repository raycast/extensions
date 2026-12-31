import {
  chartDate,
  miniDuration,
  share,
  shortDay,
  topBuckets,
  dayBuckets,
  type ActivityViews,
  type DayView,
  type WeekDay,
  type Identity,
} from "./activity-views";

export type WidgetView = "mosaic" | "week";
export type ChartView = WidgetView | "mix";
export const widgetNames = { mosaic: "Day Mosaic", week: "Activity Overview" };
const tones = {
  blue: { dark: "#79BCFF", light: "#216AB8", tile: "#93C9FF", ink: "#152435" },
  sage: { dark: "#5DDFB4", light: "#077455", tile: "#75E0BA", ink: "#152435" },
  lavender: { dark: "#C3A4FF", light: "#7942BE", tile: "#CBACFF", ink: "#152435" },
  amber: { dark: "#FFBE70", light: "#A75508", tile: "#FFBF73", ink: "#152435" },
  rose: { dark: "#FFA3BC", light: "#BB335D", tile: "#FFB6CE", ink: "#152435" },
};
export function chartColor(a: Pick<Identity, "color">, dark: boolean) {
  return dark ? tones[a.color].dark : tones[a.color].light;
}
const glyphs: Record<string, string> = {
  sun: "M8 1v2m0 10v2M1 8h2m10 0h2M3 3l1.5 1.5m7 7L13 13m0-10-1.5 1.5m-7 7L3 13M12 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  utensils: "M2 2v3c0 2.8 4 2.8 4 0V2M4 2v12m9 0V2c-2 0-3 3-3 6h3",
  moon: "M13 10A6 6 0 0 1 6 2a6 6 0 1 0 7 8Z",
  coffee: "M2 5h9v5a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3Zm9 1h2a2 2 0 0 1 0 4h-2M6 3V1",
  book: "M8 3.8C6 2 3 2 1.2 3v10c2-1 5-1 6.8 1 1.8-2 4.8-2 6.8-1V3C13 2 10 2 8 3.8Zm0 0v10",
  dumbbell: "M1 6v4m3-6v8m8-8v8m3-6v4M4 8h8",
  languages: "M2 4h7M5.5 2v2m2 0c-.5 4-2.5 5.5-5.5 7m2-5c1 3 2.5 4 4.5 5m1.5 3 2.5-7 2.5 7m-4.1-2.4h3.2",
  users:
    "M7 5a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0Zm6.2.6a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0ZM1 13v-1a4 4 0 0 1 8 0v1Zm10 0h4v-1a3 3 0 0 0-3.5-3",
  leaf: "M3 12.5c-1-6.5 4-10 11-10.5 0 7-3 12-10 10M1.5 14.5l8-8",
  sparkles: "M7.5 1 9 5.5 13.5 7 9 8.5 7.5 13 6 8.5 1.5 7 6 5.5Zm5 10 1 2.5 2.5 1-2.5 1",
  other: "M2 8h1m4.5 0h1m4.5 0h1",
};
const xml = (s: string) =>
  Array.from(s)
    .filter((c) => {
      const n = c.codePointAt(0)!;
      return n >= 32 && !(n >= 0xd800 && n <= 0xdfff) && n !== 0xfffe && n !== 0xffff;
    })
    .join("")
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
export function clippedLabel(text: string, max: number) {
  const chars = Array.from(text.trim().replace(/\s+/gu, " "));
  let used = 0,
    n = 0;
  for (const c of chars) {
    used += c.codePointAt(0)! >= 0x2e80 ? 2 : 1;
    if (used > max - 1) break;
    n++;
  }
  return chars.length > n ? chars.slice(0, n).join("") + "…" : chars.join("");
}
function theme(dark: boolean) {
  return dark
    ? {
        dark,
        bg: "#20232B",
        text: "#F4F7FF",
        muted: "#AEB9CF",
        track: "#373E4B",
        future: "#2A2F3A",
        overlap: "#E4D9C5",
      }
    : {
        dark,
        bg: "#FFFFFF",
        text: "#202633",
        muted: "#536078",
        track: "#E6EBF5",
        future: "#F4F6F9",
        overlap: "#544855",
      };
}
type Theme = ReturnType<typeof theme>;
const box = (x: number, y: number, w: number, h: number, r: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const outline = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="none" stroke="${fill}" stroke-width="1" stroke-dasharray="2.5 2.5"/>`;
const stroke = (d: string, c: string, w: number) =>
  `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
const label = (x: number, y: number, s: string, size: number, color: string, weight = 500, anchor = "start") =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${xml(s)}</text>`;
const marker = (x: number, y: number, r: number, c: string) =>
  stroke(`M${x} ${y - r}l${r} ${r}-${r} ${r}-${r}-${r}Z`, c, 1.3);
const symbol = (a: Identity, x: number, y: number, size: number, color: string) => {
  if (a.icon.startsWith("emoji:")) return label(x, y + size * 0.34, a.icon.slice(6), size, color, 510, "middle");
  return `<g transform="translate(${x - size / 2} ${y - size / 2}) scale(${size / 16})">${stroke(Object.hasOwn(glyphs, a.icon) ? glyphs[a.icon] : "M13 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z", color, 1.6)}</g>`;
};
const W = 724;
function wrapped(h: number, txt: string, t: Theme, scale: number, title: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * scale}" height="${h * scale}" viewBox="0 0 ${W} ${h}"><title>${xml(title)}</title>${box(0, 0, W, h, 15, t.bg)}<g font-family="-apple-system, Helvetica Neue, Arial, sans-serif">${txt}</g></svg>`;
}
const title = (t: Theme, head: string, detail: string) =>
  label(20, 29, head, 17, t.text, 680) + label(W - 20, 29, detail, 12, t.muted, 550, "end");
function legend(a: Identity, x: number, y: number, t: Theme, caption: string, max = 22) {
  return (
    symbol(a, x + 8, y - 5, 16, chartColor(a, t.dark)) + label(x + 25, y, clippedLabel(caption, max), 13, t.text, 570)
  );
}

function mosaic(d: DayView, t: Theme, detail: string, scale: number) {
  const max = Math.max(4, ...d.bands.map((b) => b.hours.length));
  const step = Math.floor(620 / max),
    tileWidth = max > 4 ? 48 : 53;
  const rows = d.bands
    .map((b, i) => {
      const y = 57 + i * 73;
      const value = b.start >= d.through ? "Not yet" : miniDuration(b.logged);
      return (
        label(21, y + 21, b.label, 15, t.text, 650) +
        label(21, y + 43, value, 12, t.muted) +
        b.hours
          .map((h, col) => {
            const x = 101 + col * step,
              w = tileWidth;
            const activity = h.dominant;
            const fill = activity ? tones[activity.color].tile : h.state === "future" ? t.future : t.track;
            const p = activity
              ? symbol(activity, x + w / 2, y + 22, 21, tones[activity.color].ink)
              : h.state === "future"
                ? outline(x + 13, y + 15, w - 26, 13, t.muted)
                : h.untimed.length
                  ? marker(x + w / 2, y + 21, 4, t.muted)
                  : stroke(`M${x + w / 2 - 4} ${y + 22}h8`, t.muted, 1.7);
            const ratio = (n: number) => (w * (n - h.start)) / (h.end - h.start);
            const layers = h.layers
              .map((layer) => {
                const color =
                  layer.state === "recorded"
                    ? chartColor(layer.activity!, t.dark)
                    : layer.state === "overlap"
                      ? t.overlap
                      : layer.state === "future"
                        ? t.future
                        : t.track;
                return box(x + ratio(layer.start), y + 46, ratio(layer.end) - ratio(layer.start), 6, 1, color);
              })
              .join("");
            const small = h.clock.length > 5 || max > 4;
            const textX = x + w + 8;
            return (
              box(x, y, w, 42, 6, fill) +
              p +
              layers +
              label(textX, y + 16, h.clock, small ? 10 : 12, t.muted, 520) +
              label(textX, y + 35, h.state === "future" ? "—" : miniDuration(h.logged), small ? 13 : 15, t.text, 670) +
              (activity && h.untimed.length ? marker(x + w - 8, y + 8, 3, tones[activity.color].ink) : "")
            );
          })
          .join("")
      );
    })
    .join("");
  const end = 57 + d.bands.length * 73;
  const keys = topBuckets(d.amounts, 4).filter((a) => !a.members);
  const keysRow = keys.map((a, i) => legend(a, 20 + i * 175, end + 8, t, a.name, 19)).join("");
  return wrapped(
    end + (keys.length ? 56 : 30),
    title(t, "Day Mosaic", detail) +
      rows +
      keysRow +
      label(
        20,
        end + (keys.length ? 37 : 11),
        "Solid = timed   ·   Pale/gray = unlogged   ·   ◇ untimed   ·   — not yet",
        12,
        t.muted,
        520,
      ),
    t,
    scale,
    "Day Mosaic",
  );
}

function mix(d: DayView, t: Theme, detail: string, scale: number) {
  const buckets = topBuckets(d.amounts);
  const w = W - 48;
  const clip = "mix-clips";
  let left = 24;
  const strip = buckets
    .map((g) => {
      const width = (w * g.ms) / d.logged,
        x = left;
      left += width;
      const cx = x + width / 2,
        c = t.dark ? "#162132" : "#FFFFFF";
      return (
        `<g data-share-ms="${g.ms}" data-key="${xml(g.key)}"><title>${xml(g.name)} · ${miniDuration(g.ms)} · ${share(g.ms, d.logged)}</title>` +
        box(x, 84, width, 74, 0, chartColor(g, t.dark)) +
        (width >= 65
          ? symbol(g, cx, 111, 21, c) + label(cx, 142, share(g.ms, d.logged), 13, c, 690, "middle")
          : width >= 23
            ? symbol(g, cx, 121, 16, c)
            : "") +
        "</g>"
      );
    })
    .join("");
  const legendRows = Math.ceil(buckets.length / 4);
  const items = buckets
    .map((g, i) => {
      const x = 25 + (i % 4) * 172,
        y = 202 + 60 * Math.floor(i / 4);
      return (
        legend(g, x, y, t, g.name, 19) +
        label(x, y + 29, miniDuration(g.ms) + " · " + share(g.ms, d.logged), 16, chartColor(g, t.dark), 620)
      );
    })
    .join("");
  const foot = 175 + Math.max(1, legendRows) * 60 + 28;
  return wrapped(
    foot + 17,
    title(t, "Today’s Activity Mix", detail) +
      label(24, 62, "TIMED RECORDS", 12, t.muted, 640) +
      label(W - 24, 62, miniDuration(d.logged) + " total", 17, t.text, 690, "end") +
      (d.logged
        ? `<defs><clipPath id="${clip}">${box(24, 84, w, 74, 8, "#FFFFFF")}</clipPath></defs><g clip-path="url(#${clip})">${strip}</g>`
        : box(24, 84, w, 74, 8, t.track) + label(W / 2, 126, "No timed records", 15, t.muted, 620, "middle")) +
      items +
      label(
        24,
        foot,
        "Share of estimated activity time. Overlaps count in each activity, not as wall-clock time.",
        12,
        t.muted,
        520,
      ),
    t,
    scale,
    "Activity Mix",
  );
}
function weekStack(
  d: WeekDay,
  buckets: ReturnType<typeof topBuckets>,
  x: number,
  baseline: number,
  col: number,
  vh: number,
  max: number,
  t: Theme,
) {
  const w = 60;
  const left = x + (col - w) / 2,
    mid = x + col / 2;
  const factor = vh / max;
  const weekday = shortDay(d.date),
    tail = chartDate(d.date);
  const heading =
    label(
      mid,
      baseline + 20,
      weekday,
      13,
      d.state === "current" ? t.text : t.muted,
      d.state === "current" ? 730 : 560,
      "middle",
    ) + label(mid, baseline + 35, tail, 11, t.muted, 490, "middle");
  if (d.state === "future")
    return (
      `<g data-day="${d.date}" data-status="future">` +
      outline(mid - 18, baseline - 8, 36, 8, t.muted) +
      label(mid, baseline - 14, "—", 13, t.muted, 620, "middle") +
      heading +
      "</g>"
    );
  let cursor = 0;
  const dTotal = d.value.logged,
    y = baseline - dTotal * factor - 8;
  const parts = dayBuckets(d.value.amounts, buckets)
    .map((a) => {
      const h = a.ms * factor,
        top = baseline - cursor - h;
      cursor += h;
      return (
        `<g data-ms="${a.ms}"><title>${xml(a.name)} · ${miniDuration(a.ms)}</title>` +
        box(left, top, w, h, Math.min(3, h / 2), chartColor(a, t.dark)) +
        (h >= 14 ? symbol(a, mid, top + h / 2, Math.min(21, h - 3), t.dark ? "#162132" : "#FFFFFF") : "") +
        "</g>"
      );
    })
    .join("");
  return (
    `<g data-day="${d.date}" data-status="${d.state}" data-total="${dTotal}">` +
    parts +
    (!dTotal ? stroke(`M${mid - 13} ${baseline}h26`, t.muted, 1.8) : "") +
    label(mid, y, miniDuration(dTotal), 14, t.text, d.state === "current" ? 720 : 570, "middle") +
    (d.value.points.length ? marker(mid + miniDuration(dTotal).length * 3.4 + 9, y - 4, 4, t.muted) : "") +
    heading +
    "</g>"
  );
}
function week(v: ActivityViews, t: Theme, detail: string, scale: number) {
  const left = 48,
    right = W - 20,
    baseline = 247,
    height = 174;
  const col = (right - left) / v.week.length;
  const buckets = topBuckets(v.weekAmounts);
  const nRows = Math.ceil(buckets.length / 4);
  const legends = buckets
    .map((a, i) => legend(a, 24 + (i % 4) * 171, 314 + Math.floor(i / 4) * 24, t, a.name, 19))
    .join("");
  const grid = [0, v.weekCeiling / 2, v.weekCeiling]
    .map((n) => {
      const y = baseline - (height * n) / v.weekCeiling;
      return (
        stroke(`M${left} ${y}H${right}`, t.track, 1) +
        label(left - 8, y + 4, n === 0 ? "0h" : miniDuration(n), 11, t.muted, 530, "end")
      );
    })
    .join("");
  const footer = 310 + Math.max(1, nRows) * 24;
  return wrapped(
    footer + 19,
    title(t, "Week Stack", detail) +
      label(25, 57, miniDuration(v.weekLogged) + " timed", 14, t.text, 620) +
      label(
        W - 24,
        57,
        v.weekUntimed ? "◇ " + v.weekUntimed + " untimed · excluded" : "Duration by activity",
        12,
        t.muted,
        530,
        "end",
      ) +
      grid +
      v.week.map((d, i) => weekStack(d, buckets, left + i * col, baseline, col, height, v.weekCeiling, t)).join("") +
      legends +
      label(25, footer, "0m  no timed records   ·   —  not yet   ·   scheduled times do not count", 12, t.muted, 520),
    t,
    scale,
    "Week Stack",
  );
}
// Raycast List rows provide fixed image accessory slots, not a resizable
// chart. Neighboring slots carry slices of one horizontally stacked bar;
// all three days use the same zero and maximum, even on a narrow card.
const OVERVIEW_BAR_SLOTS = 5;
export function overviewBarArtwork(
  day: ActivityViews["recent"][number],
  buckets: ReturnType<typeof topBuckets>,
  max: number,
  dark: boolean,
) {
  const size = 16;
  const t = theme(dark);
  const totalWidth = size * OVERVIEW_BAR_SLOTS;
  let x = 0;
  const parts = dayBuckets(day.value.amounts, buckets).map((item) => {
    const start = x;
    x += (totalWidth * item.ms) / max;
    return { start, end: x, fill: chartColor(item, dark) };
  });
  return Array.from({ length: OVERVIEW_BAR_SLOTS }, (_, slot) => {
    const lo = slot * size,
      hi = lo + size;
    const fills = parts
      .map((part) => {
        const from = Math.max(lo, part.start),
          through = Math.min(hi, part.end);
        if (through <= from) return "";
        return box(from - lo, 4, through - from, 8, 0, part.fill);
      })
      .join("");
    const untimed = slot === 0 && !parts.length && day.value.points.length ? marker(4, 8, 2.2, t.muted) : "";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 16 16" data-slot="${slot}">${box(0, 4, size, 8, 0, t.track)}${fills}${untimed}</svg>`;
    return "data:image/svg+xml," + encodeURIComponent(svg);
  });
}

export function activitySVG(v: ActivityViews, view: ChartView, dark: boolean, scale = 1) {
  const t = theme(dark);
  const detail =
    view === "week"
      ? chartDate(v.week[0].date) + " – " + chartDate(v.week.at(-1)!.date)
      : chartDate(v.today.date) + "  ·  " + v.today.displayClock(v.today.from) + "–" + v.today.displayClock(v.today.to);
  if (view === "mosaic") return mosaic(v.today, t, detail, scale);
  if (view === "mix") return mix(v.today, t, detail, scale);
  return week(v, t, detail, scale);
}
