// Draws the yearly PDF. Coordinates have their origin at the bottom left, as in PDF itself.
import { environment } from "@raycast/api";
import { createWriteStream, mkdirSync, renameSync } from "fs";
import { join } from "path";
import PDFDocument from "pdfkit";
import { HourRow, KeyRow, loadYear, REPORTS } from "./data";
import { CREAM, full, hex, INK, inkOn, keyName, mix, onKeyboard, ramp, RGB, ROWS, short } from "./keys";

const W = 960;
const H = 540;
const M = 46;
const BAND = 44; // height of the scalloped strip at the foot of a page
const MONTHS = "January February March April May June July August September October November December".split(" ");
const DAYS = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");

const PAPER = hex("#EFEFE6");
const CARD = hex("#FFFEFA");
const INK2 = hex("#4B5E54");
const FOREST = hex("#1F3B30");
const LIME = hex("#DCF94C");
const LINE = hex("#D5D6CB");
const EMPTY = hex("#E4E4DA");
const GREEN = hex("#93CB45");

const FONTS = { Title: "Fraunces-Bold", Text: "Inter-Regular", Strong: "Inter-SemiBold" };
/** Kerning pulls commas under the next digit, so numbers go without it. */
const PLAIN = { features: { kern: false } as unknown as PDFKit.Mixins.OpenTypeFeatures[] };
type Font = keyof typeof FONTS;
type Align = "l" | "m" | "r";
type Point = [number, number];
type Tally<K> = Map<K, number>;

const add = <K>(t: Tally<K>, k: K, n: number) => t.set(k, (t.get(k) ?? 0) + n);
const sum = (ns: Iterable<number>) => [...ns].reduce((a, b) => a + b, 0);
const ranked = <K>(t: Tally<K>) => [...t].sort((a, b) => b[1] - a[1]);
const pad = (n: number) => String(n).padStart(2, "0");
const plural = (n: number, word: string) => (n === 1 ? word : `${word}s`);
const spoken = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")} million` : full(n));

// Days are handled as whole numbers since 1970, which keeps clock changes out of it.
const toDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 864e5;
const firstOf = (year: number) => Date.UTC(year, 0, 1) / 864e5;
const dateOf = (day: number) => new Date(day * 864e5);
const monthOf = (day: number) => dateOf(day).getUTCMonth();
const weekday = (day: number) => (dateOf(day).getUTCDay() + 6) % 7; // Monday is 0
const dayAndMonth = (day: number) => `${dateOf(day).getUTCDate()} ${MONTHS[monthOf(day)]}`;

class Page {
  private pages = 0;
  private height = H; // 0 inside turned(), where the origin moves

  constructor(
    readonly doc: PDFKit.PDFDocument,
    private footer: string,
  ) {}

  private y(y: number) {
    return this.height - y;
  }

  private use(font: Font, size: number) {
    return this.doc.font(join(environment.assetsPath, "fonts", `${FONTS[font]}.ttf`)).fontSize(size);
  }

  width(s: string, font: Font, size: number, track = 0) {
    return this.use(font, size).widthOfString(s, PLAIN) + track * size * Math.max(0, s.length - 1);
  }

  text(x: number, y: number, s: string, font: Font, size: number, color: RGB = INK, align: Align = "l", track = 0) {
    const width = this.width(s, font, size, track);
    this.doc.fillColor(toHex(color)).text(s, x - { l: 0, m: width / 2, r: width }[align], this.y(y), {
      ...PLAIN,
      lineBreak: false,
      baseline: "alphabetic",
      characterSpacing: track * size,
    });
    return width;
  }

  rect(x: number, y: number, w: number, h: number, r: number, color: RGB) {
    this.doc.roundedRect(x, this.y(y + h), w, h, r).fill(toHex(color));
  }

  /** A closed shape or a line; `d` gets a function that writes one point in SVG path form. */
  path(d: (p: (x: number, y: number) => string) => string) {
    return this.doc.path(d((x, y) => `${x.toFixed(3)} ${this.y(y).toFixed(3)}`));
  }

  turned(x: number, y: number, degrees: number, draw: () => void) {
    this.doc.save().translate(x, this.y(y)).rotate(-degrees);
    this.height = 0;
    draw();
    this.height = H;
    this.doc.restore();
  }

  /** A keycap: lip underneath, softly lit face on top. */
  cap(x: number, y: number, w: number, h: number, fill: RGB, r = 8, lip = 5) {
    this.rect(x, y, w, h - lip, r, mix(fill, INK, 0.3));
    const light = this.doc.linearGradient(0, this.y(y + h), 0, this.y(y + lip));
    light.stop(0, toHex(mix(fill, CARD, 0.22))).stop(1, toHex(fill));
    this.doc.roundedRect(x, this.y(y + h), w, h - lip, r).fill(light);
  }

  /** A bar standing on y, with rounded top corners. */
  bar(a: number, b: number, y: number, h: number, color: RGB) {
    const q = 4;
    this.path(
      (p) =>
        `M ${p(a, y)} L ${p(b, y)} L ${p(b, y + h - q)} Q ${p(b, y + h)} ${p(b - q, y + h)} ` +
        `L ${p(a + q, y + h)} Q ${p(a, y + h)} ${p(a, y + h - q)} Z`,
    ).fill(toHex(color));
  }

  start(
    title: [before: string, marked: string, after: string],
    sub: string,
    look: { bg?: RGB; band?: RGB; swipe?: RGB; ink?: RGB; ink2?: RGB } = {},
  ) {
    const { bg = PAPER, band = LIME, swipe = LIME, ink = INK, ink2 = INK2 } = look;
    if (this.pages++) this.doc.addPage();
    this.rect(0, 0, W, H, 0, bg);

    const [edge, step] = [BAND - 5, 16];
    this.path((p) => {
      let d = `M ${p(-step, 0)} L ${p(-step, edge)}`;
      for (let x = -step; x <= W; x += step)
        d +=
          ` C ${p(x + 4, edge)} ${p(x + 4, edge + 5)} ${p(x + 8, edge + 5)}` +
          ` C ${p(x + 12, edge + 5)} ${p(x + 12, edge)} ${p(x + 16, edge)}`;
      return `${d} L ${p(W + step, 0)} Z`;
    }).fill(toHex(band));
    this.text(M, 16, this.footer, "Strong", 9.5, inkOn(band));
    this.text(W - M, 16, String(this.pages), "Strong", 9.5, inkOn(band), "r");

    let size = 38;
    const track = -0.028;
    const width = (s: string) => this.width(s, "Title", size) + track * size * s.length;
    while (width(title.join("")) > W - 2 * M) size--;
    const y = H - 62;
    const x1 = M + width(title[0]);
    const x2 = x1 + width(title[1]);
    this.turned(x1 - 4, y - size * 0.24, 0.7, () => this.rect(0, 0, x2 - x1 + 9, size * 0.52, 5, swipe));
    [M, x1, x2].forEach((x, i) => this.text(x, y, title[i], "Title", size, ink, "l", track));
    this.text(M, y - 29, sub, "Text", 13, ink2, "l", -0.01);
  }
}

/** The color as pdfkit wants it. */
function toHex(c: RGB): string {
  return `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function arrow(p: Page, x: number, y: number, r: number, direction: string, color: RGB) {
  const start = { "→": 0, "↑": 90, "←": 180, "↓": 270 }[direction] ?? 0;
  const at = (i: number): Point => {
    const a = ((start + 120 * i) * Math.PI) / 180;
    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  };
  p.path((q) => `M ${q(...at(0))} L ${q(...at(1))} L ${q(...at(2))} Z`).fill(toHex(color));
}

function keyboard(p: Page, counts: Tally<string>) {
  const keys = onKeyboard(Object.fromEntries(counts));
  const top = Math.max(1, ...Object.values(keys));
  const gap = 5;
  const unit = (W - 2 * M + gap) / 14.5;

  const draw = (k: string, legend: string, x: number, y: number, w: number, h: number) => {
    const n = keys[k] ?? 0;
    const small = h < 40;
    const lip = small ? 3 : 5;
    const fill = n ? ramp(Math.sqrt(n / top)) : EMPTY;
    p.cap(x, y, w, h, fill, small ? 6 : 9, lip);
    const ink = n ? inkOn(fill) : INK2;
    const mid = y + lip + (h - lip) / 2;
    const one = legend.length === 1;
    if ("←→↑↓".includes(legend)) arrow(p, x + 13, small ? mid : y + h - 14, 4.5, legend, ink);
    else if (small) p.text(x + 8, mid - 3.4, legend, "Strong", 9.5, ink);
    else p.text(x + 9, y + h - (one ? 18 : 16), legend, "Strong", one ? 15 : 10.5, ink);
    if (n) p.text(x + w - 7, small ? mid - 3.2 : y + lip + 7, short(n), "Text", small ? 8.5 : 9.5, ink, "r");
  };

  let y = H - 104;
  ROWS.forEach((row, i) => {
    const h = i === 0 ? 31 : 52;
    y -= h;
    let x = M;
    for (const [k, legend, w] of row) {
      if (k === "up_arrow") {
        const half = (h - 2) / 2;
        draw(k, legend, x, y + half + 2, w * unit - gap, half);
        draw("down_arrow", "↓", x, y, w * unit - gap, half);
      } else draw(k, legend, x, y, w * unit - gap, h);
      x += w * unit;
    }
    y -= gap;
  });

  // legend, on the same square-root scale as the keys
  const [ly, lw] = [y - 17, 260];
  const scale = p.doc.linearGradient(M, 0, M + lw, 0);
  [0, 0.25, 0.5, 0.75, 1].forEach((t) => scale.stop(t, toHex(ramp(t))));
  p.doc.roundedRect(M, H - ly - 10, lw, 10, 5).fill(scale);
  for (const t of [0, 0.25, 0.5, 0.75, 1])
    if (t === 0 || t === 1 || top > 30)
      p.text(M + lw * t, ly - 12, short(top * t * t), "Text", 9, INK2, t === 0 ? "l" : t === 1 ? "r" : "m");
  p.text(M + lw + 14, ly + 1.5, "presses per key", "Text", 9.5, INK2);
  const drawn = new Set([...ROWS.flat().map(([k]) => k), "down_arrow"]);
  const other = sum(Object.entries(keys).map(([k, n]) => (drawn.has(k) ? 0 : n)));
  if (other)
    p.text(
      W - M,
      ly + 1.5,
      `${full(other)} more on keys not drawn here, listed on the last page`,
      "Text",
      9.5,
      INK2,
      "r",
    );
}

function ranking(p: Page, counts: Tally<string>, total: number) {
  const top = ranked(counts).slice(0, 10);
  const [h, x, longest] = [26, M + 92, 470];
  top.forEach(([k, n], i) => {
    const y = H - 146 - i * 33.5;
    const w = (longest * n) / top[0][1];
    const tip = Math.min(11, w);
    const r = Math.min(6, Math.max(w - tip, 0) / 2);
    p.text(x - 12, y - 4.6, keyName(k), "Strong", 13, INK, "r");
    p.path(
      (q) =>
        `M ${q(x + r, y - h / 2)} L ${q(x + w - tip, y - h / 2)} L ${q(x + w, y)} L ${q(x + w - tip, y + h / 2)} ` +
        `L ${q(x + r, y + h / 2)} Q ${q(x, y + h / 2)} ${q(x, y + h / 2 - r)} L ${q(x, y - h / 2 + r)} ` +
        `Q ${q(x, y - h / 2)} ${q(x + r, y - h / 2)} Z`,
    ).fill(toHex(FOREST));
    const share = `${((100 * n) / total).toFixed(1)}%`;
    if (w > 92) {
      p.text(x + 12, y - 4, full(n), "Strong", 11.5, LIME);
      p.text(x + w + 8, y - 4, share, "Text", 11.5);
    } else {
      const width = p.text(x + w + 8, y - 4, full(n), "Strong", 11.5);
      p.text(x + w + 16 + width, y - 4, share, "Text", 11.5);
    }
  });

  // the top three as key stickers
  const spots: [x: number, y: number, size: number, tilt: number, fill: RGB][] = [
    [762, 296, 112, -7, FOREST],
    [700, 172, 86, 8, CARD],
    [838, 142, 74, -5, GREEN],
  ];
  top.slice(0, 3).forEach(([k], i) => {
    const [x0, y0, s, tilt, fill] = spots[i];
    const label = keyName(k);
    const size = Math.min(s * 0.46, (s * 0.74) / Math.max(p.width(label, "Title", 10) / 10, 0.1));
    p.turned(x0, y0, tilt, () => {
      p.rect(-s / 2 - 6, -s / 2 - 10, s + 12, s + 12, s * 0.22 + 4, mix(LIME, INK, 0.16));
      p.rect(-s / 2 - 6, -s / 2 - 6, s + 12, s + 12, s * 0.22 + 4, CARD);
      p.cap(-s / 2, -s / 2, s, s, fill, s * 0.2, s * 0.09);
      p.text(0, s * 0.045 - size * 0.33, label, "Title", size, fill === FOREST ? LIME : INK, "m", -0.02);
    });
  });
}

/** Each week's typing by hour of day, stacked through the year. */
function folded(p: Page, year: number, hours: HourRow[]) {
  const soft = hex("#9DB3A4");
  const weeks = new Map<number, number[]>();
  for (const { day, hour, n } of hours) {
    const w = Math.floor((toDay(day) - firstOf(year)) / 7);
    if (!weeks.has(w)) weeks.set(w, new Array(24).fill(0));
    weeks.get(w)![hour] += n;
  }
  const first = Math.min(...weeks.keys());
  const count = Math.max(...weeks.keys()) - first + 1;
  const peak = Math.max(...[...weeks.values()].flat());
  const most = Math.max(...[...weeks.values()].map(sum));
  const [x0, x1, low] = [M + 44, W - M, 82];
  const step = Math.min((H - 178 - low) / Math.max(count - 1, 1), 40);
  const base = low + step * (count - 1);
  const amp = Math.min(H - 114 - base, Math.max(64, step * 4.2));
  const X = (h: number) => x0 + ((x1 - x0) * h) / 24;

  for (let h = 0; h <= 24; h += 3)
    p.text(X(h), low - 18, `${pad(h)}:00`, "Text", 9.5, soft, h === 0 ? "l" : h === 24 ? "r" : "m");
  let seen = -1;
  for (let i = 0; i < count; i++) {
    const y = base - i * step;
    const v = weeks.get(first + i) ?? new Array(24).fill(0);
    const month = monthOf(firstOf(year) + 7 * (first + i));
    if (month !== seen) p.text(x0 - 12, y - 3, MONTHS[month].slice(0, 3), "Text", 9.5, soft, "r");
    seen = month;
    // hourly totals at bin centers, wrapped across midnight, joined smoothly
    const at = (h: number): Point => [X(h + 0.5), y + (amp * v[(h + 24) % 24]) / peak];
    const midnight = (at(-1)[1] + at(0)[1]) / 2;
    const line: Point[] = [[x0, midnight], ...Array.from({ length: 24 }, (_, h) => at(h)), [x1, midnight]];
    const curve = (q: (x: number, y: number) => string) =>
      line
        .slice(1)
        .map((b, j) => {
          const a = line[j];
          const mid = (a[0] + b[0]) / 2;
          return `C ${q(mid, a[1])} ${q(mid, b[1])} ${q(...b)}`;
        })
        .join(" ");
    p.path((q) => `M ${q(x0, y)} L ${q(...line[0])} ${curve(q)} L ${q(x1, y)} Z`).fill(toHex(FOREST));
    p.doc.lineWidth(1.25);
    p.path((q) => `M ${q(...line[0])} ${curve(q)}`).stroke(toHex(mix(hex("#5B8567"), LIME, sum(v) / most)));
  }
}

function calendar(p: Page, year: number, daily: Tally<number>) {
  const [busiest, top] = ranked(daily)[0];
  const jan1 = firstOf(year);
  const offset = weekday(jan1);
  const days = firstOf(year + 1) - jan1;
  const x0 = M + 34;
  const cell = (W - M - x0) / (Math.floor((days + offset - 1) / 7) + 1);
  const ytop = H - 138;
  ["Mon", "Wed", "Fri", "Sun"].forEach((d, i) => p.text(M, ytop - (2 * i + 0.5) * cell - 3, d, "Text", 9.5, INK2));
  for (let i = 0; i < days; i++) {
    const n = daily.get(jan1 + i) ?? 0;
    const row = weekday(jan1 + i);
    const x = x0 + Math.floor((i + offset) / 7) * cell;
    const y = ytop - (row + 1) * cell;
    p.rect(x + 1, y + 1, cell - 2, cell - 2, 3.5, n ? ramp(0.12 + (0.88 * n) / top) : EMPTY);
    if (jan1 + i === busiest) {
      const side = cell + 0.8;
      p.doc.lineWidth(1.6).roundedRect(x - 0.4, H - (y - 0.4 + side), side, side, 4.5);
      p.doc.stroke(toHex(INK));
    }
    if (dateOf(jan1 + i).getUTCDate() === 1)
      p.text(x + 1 + (row ? cell : 0), ytop + 8, MONTHS[monthOf(jan1 + i)].slice(0, 3), "Text", 9.5, INK2);
  }

  const months: Tally<number> = new Map();
  for (const [d, n] of daily) add(months, monthOf(d), n);
  const best = Math.max(...months.values());
  const [by, bh, slot] = [82, 112, (W - M - x0) / 12];
  p.text(x0, by + bh + 27, "Month by month", "Title", 17, INK, "l", -0.02);
  p.doc
    .lineWidth(1)
    .moveTo(x0, H - by)
    .lineTo(W - M, H - by)
    .stroke(toHex(LINE));
  MONTHS.forEach((name, m) => {
    const x = x0 + m * slot;
    const n = months.get(m) ?? 0;
    p.text(x + slot / 2, by - 15, name.slice(0, 3), "Text", 9.5, INK2, "m");
    if (!n) return;
    const h = Math.max((bh * n) / best, 8);
    p.bar(x + 13, x + slot - 13, by, h, FOREST);
    p.text(x + slot / 2, by + h + 6, short(n), "Strong", 10, INK, "m");
  });
}

function table(p: Page, counts: Tally<string>, days: number) {
  const items = ranked(counts);
  const columns = Math.max(3, Math.ceil(items.length / 27));
  const per = items.length > 40 ? Math.min(27, Math.ceil(items.length / columns)) : 27;
  const cw = (W - 2 * M + 34) / columns;
  for (let col = 0; col * per < items.length; col++) {
    const x = M + col * cw;
    const r = x + cw - 34;
    let y = H - 122;
    p.text(r - 46, y, "presses", "Text", 8.5, INK2, "r");
    p.text(r, y, "per day", "Text", 8.5, INK2, "r");
    for (const [k, n] of items.slice(col * per, (col + 1) * per)) {
      y -= 12.8;
      const a = p.text(x, y, keyName(k), "Strong", 9.5);
      const b = p.text(r - 46, y, full(n), "Text", 9.5, INK, "r");
      const [from, to] = [x + a + 7, r - 46 - b - 6];
      if (to > from) {
        p.doc.save().lineWidth(1.1).lineCap("round").dash(0.01, { space: 4.2 });
        p.doc
          .moveTo(from, H - y - 2.6)
          .lineTo(to, H - y - 2.6)
          .stroke("#A9B0A0");
        p.doc.restore();
      }
      const v = n / days;
      p.text(r, y, v >= 10 ? full(v) : v >= 0.05 ? v.toFixed(1) : "<0.1", "Text", 9.5, INK, "r");
    }
  }
}

export function draw(doc: PDFKit.PDFDocument, year: number, keys: KeyRow[], hours: HourRow[], partial: boolean) {
  const counts: Tally<string> = new Map();
  const daily: Tally<number> = new Map();
  for (const { day, key, n } of keys) {
    add(counts, key, n);
    add(daily, toDay(day), n);
  }
  const total = sum(counts.values());
  const days = daily.size;
  const [first, last] = [Math.min(...daily.keys()), Math.max(...daily.keys())];
  const p = new Page(doc, `Keywrapped ${year}`);

  const span = first === last ? dayAndMonth(first) : `${dayAndMonth(first)} to ${dayAndMonth(last)}`;
  p.start(
    ["You pressed ", `${spoken(total)} ${plural(total, "key")}`, ` in ${year}${partial ? " so far" : ""}.`],
    `${span}, with typing on ${days} ${plural(days, "day")}. Each press counts as the key you meant, after any remapping.`,
  );
  keyboard(p, counts);

  const order = ranked(counts);
  const ten = (100 * sum(order.slice(0, 10).map(([, n]) => n))) / total;
  p.start(
    [`${keyName(order[0][0])} did `, "the most work", "."],
    `1 press in ${Math.round(total / order[0][1])} was ${keyName(order[0][0])}. ` +
      `Your ten most used keys made up ${ten.toFixed(0)}% of everything.`,
    { bg: LIME, band: FOREST, swipe: CARD, ink2: hex("#2C4637") },
  );
  ranking(p, counts, total);

  if (hours.length) {
    const byHour: Tally<number> = new Map();
    for (const { hour, n } of hours) add(byHour, hour, n);
    p.start(
      ["Folded at 24 hours, you peak at ", `${pad(ranked(byHour)[0][0])}:00`, "."],
      "One line per week, first week at the top. Height is presses in that hour; brighter lines are busier weeks.",
      { bg: FOREST, swipe: hex("#3F6A4F"), ink: CREAM, ink2: hex("#C3CFC2") },
    );
    folded(p, year, hours);
  }

  const [busiest, n] = ranked(daily)[0];
  p.start(
    [`${DAYS[dateOf(busiest).getUTCDay()]} ${dayAndMonth(busiest)} was `, "your busiest day", "."],
    `${full(n)} presses, against ${full(total / days)} on an average typing day. ` +
      "Darker squares are busier; gray means nothing was counted.",
  );
  calendar(p, year, daily);

  p.start(["Every key ", "you pressed", "."], `${counts.size} different keys, ${full(total)} presses.`);
  table(p, counts, days);
}

export const reportPath = (year: string) => join(REPORTS, `Keywrapped ${year}.pdf`);

export async function makeReport(year: string): Promise<string> {
  const [keys, hours] = await loadYear(year);
  if (!keys.length) throw new Error(`No key presses recorded in ${year}`);
  mkdirSync(REPORTS, { recursive: true });
  const out = reportPath(year);
  const doc = new PDFDocument({
    size: [W, H],
    margin: 0,
    font: join(environment.assetsPath, "fonts", `${FONTS.Text}.ttf`),
    info: { Title: `Keywrapped ${year}` },
  });
  await new Promise<void>((done, fail) => {
    const file = createWriteStream(`${out}.tmp`);
    file.on("finish", done).on("error", fail);
    doc.on("error", fail).pipe(file);
    draw(doc, Number(year), keys, hours, year === String(new Date().getFullYear()));
    doc.end();
  });
  renameSync(`${out}.tmp`, out);
  return out;
}
