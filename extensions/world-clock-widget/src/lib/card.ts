// Clock cards for the World Clock grid: a big time on a card that is light while the sun is up
// where the city is, and dark after sunset. Drawn as SVG, so nothing is fetched or stored.

import * as Flags from "country-flag-icons/string/3x2";

const RAD = Math.PI / 180;

/**
 * The sun's height above the horizon in degrees at `at` for a place, from a standard low-precision
 * solar position formula (good to well under a degree, plenty for day or night).
 */
export function sunElevation(at: Date, lat: number, lng: number) {
  const d = (at.getTime() - 946_728_000_000) / 86_400_000; // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (((18.697374558 + 24.06570982441908 * d) % 24) + 24) % 24;
  const hourAngle = (gmst * 15 + lng) * RAD - ra;
  return (
    Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(hourAngle)) / RAD
  );
}

/** Whether it is daytime: the sun is up where the city is, or 6:00–17:59 on its clock if its location is unknown. */
export function isDaytime(at: Date, wall: Date, place?: { lat?: number; lng?: number }) {
  if (place && typeof place.lat === "number" && typeof place.lng === "number") {
    return sunElevation(at, place.lat, place.lng) > -0.833;
  }
  const h = wall.getHours();
  return h >= 6 && h < 18;
}

const escapeXml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c] ?? c);

export type CardInput = {
  /** City name, drawn at the top of the card. */
  city: string;
  /** Two-letter country code for the flag beside the city; no flag when missing. */
  iso2?: string;
  /** "7:55 PM" or "19:55". */
  time: string;
  /** Line under the time, such as "Friday · Dec 18" or "Tomorrow · +7h". */
  bottom: string;
  /** Pill at the bottom right, such as "LOCAL" or "PRIMARY". */
  badge?: string;
  day: boolean;
};

const DAY = {
  bg: ["#FFFFFF", "#DDEBFF"],
  text: "#0F172A",
  muted: "#5B6B82",
  badgeBg: "#0F172A",
  badgeText: "#FFFFFF",
  edge: "#C9DAF2",
  flagEdge: "#0F172A",
};
const NIGHT = {
  bg: ["#243049", "#0B1120"],
  text: "#F8FAFC",
  muted: "#9AA8BF",
  badgeBg: "#F8FAFC",
  badgeText: "#0B1120",
  edge: "#33415C",
  flagEdge: "#FFFFFF",
};

const FONT = "-apple-system, 'SF Pro Display', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const FLAG = { x: 24, y: 25, w: 33, h: 22 };

type Box = { x: number; y: number; w: number; h: number };

/** The country's flag as an SVG fragment placed at `box`, with rounded corners. */
function flagFragment(iso2: string | undefined, edge: string, box: Box = FLAG, id = "wc-flag") {
  const source = iso2 ? (Flags as Record<string, string>)[iso2.toUpperCase()] : undefined;
  if (!source) return "";
  const { x, y, w, h } = box;
  const placed = source.replace(
    "<svg ",
    `<svg x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" `,
  );
  return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/></clipPath>
  <g clip-path="url(#${id})">${placed}</g>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="none" stroke="${edge}" stroke-opacity="0.15"/>`;
}

const truncate = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s);

/** A 360×240 clock card as an SVG data URL, for a Grid.Item's content. */
export function clockCard({ city, iso2, time, bottom, badge, day }: CardInput) {
  const t = day ? DAY : NIGHT;
  const [clock, suffix] = time.split(" ");
  const flag = flagFragment(iso2, t.flagEdge);
  const nameX = flag ? FLAG.x + FLAG.w + 11 : 24;
  const badgeWidth = badge ? badge.length * 7.9 + 24 : 0;

  const sky = day
    ? `<circle cx="314" cy="40" r="26" fill="#FFD54A" opacity="0.25"/>
       <circle cx="314" cy="40" r="15" fill="#FFC107"/>`
    : `<mask id="wc-moon"><rect width="360" height="240" fill="#fff"/><circle cx="322" cy="33" r="14" fill="#000"/></mask>
       <circle cx="314" cy="40" r="15" fill="#E8EDF7" mask="url(#wc-moon)"/>
       <circle cx="268" cy="28" r="1.6" fill="#E8EDF7" opacity="0.8"/>
       <circle cx="284" cy="70" r="1.3" fill="#E8EDF7" opacity="0.6"/>
       <circle cx="338" cy="78" r="1.5" fill="#E8EDF7" opacity="0.7"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="240" viewBox="0 0 360 240">
  <defs>
    <linearGradient id="wc-bg" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="${t.bg[0]}"/>
      <stop offset="1" stop-color="${t.bg[1]}"/>
    </linearGradient>
  </defs>
  <rect x="1" y="1" width="358" height="238" rx="26" fill="url(#wc-bg)" stroke="${t.edge}" stroke-width="2"/>
  ${sky}
  ${flag}
  <text x="${nameX}" y="43" font-family="${FONT}" font-size="21" font-weight="700" fill="${t.text}">${escapeXml(truncate(city, flag ? 17 : 20))}</text>
  <text x="21" y="146" font-family="${FONT}" fill="${t.text}">
    <tspan font-size="84" font-weight="600" letter-spacing="-2">${escapeXml(clock)}</tspan>${
      suffix ? `<tspan font-size="27" font-weight="600" dx="8">${escapeXml(suffix)}</tspan>` : ""
    }
  </text>
  <text x="24" y="206" font-family="${FONT}" font-size="18" font-weight="500" fill="${t.muted}">${escapeXml(bottom)}</text>
  ${
    badge
      ? `<rect x="${336 - badgeWidth}" y="187" width="${badgeWidth}" height="25" rx="12.5" fill="${t.badgeBg}"/>
  <text x="${336 - badgeWidth / 2}" y="204" text-anchor="middle" font-family="${FONT}" font-size="11.5" font-weight="700" letter-spacing="1.1" fill="${t.badgeText}">${escapeXml(badge)}</text>`
      : ""
  }
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export type SlimCardInput = {
  city: string;
  iso2?: string;
  /** Country or region, at the bottom left. */
  detail: string;
  time: string;
  /** "Tomorrow" or "Yesterday", as a pill; none when it's the same day. */
  dayTag?: string;
  /** Offset from local time, such as "+14h". */
  offset: string;
  day: boolean;
};

/** A small 320×180 card for the Others section: the same facts as a list row, four to a line. */
export function slimCard({ city, iso2, detail, time, dayTag, offset, day }: SlimCardInput) {
  const t = day ? DAY : NIGHT;
  const [clock, suffix] = time.split(" ");
  const box = { x: 18, y: 19, w: 30, h: 20 };
  const flag = flagFragment(iso2, t.flagEdge, box);
  const nameX = flag ? box.x + box.w + 10 : 18;
  const tagWidth = dayTag ? dayTag.length * 9.6 + 22 : 0;
  const offsetWidth = offset.length * 10.5;
  const tagX = 302 - offsetWidth - 10 - tagWidth;
  const detailMax = dayTag ? 11 : 20;

  const sky = day
    ? `<circle cx="294" cy="30" r="16" fill="#FFD54A" opacity="0.28"/><circle cx="294" cy="30" r="9.5" fill="#FFC107"/>`
    : `<mask id="wc-moon"><rect width="320" height="180" fill="#fff"/><circle cx="299" cy="25" r="9" fill="#000"/></mask>
       <circle cx="294" cy="30" r="9.5" fill="#E8EDF7" mask="url(#wc-moon)"/>
       <circle cx="268" cy="22" r="1.3" fill="#E8EDF7" opacity="0.7"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">
  <defs>
    <linearGradient id="wc-bg" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="${t.bg[0]}"/>
      <stop offset="1" stop-color="${t.bg[1]}"/>
    </linearGradient>
  </defs>
  <rect x="1" y="1" width="318" height="178" rx="22" fill="url(#wc-bg)" stroke="${t.edge}" stroke-width="2"/>
  ${sky}
  ${flag}
  <text x="${nameX}" y="36" font-family="${FONT}" font-size="22" font-weight="700" fill="${t.text}">${escapeXml(truncate(city, flag ? 14 : 17))}</text>
  <text x="16" y="111" font-family="${FONT}" fill="${t.text}">
    <tspan font-size="56" font-weight="600" letter-spacing="-1.5">${escapeXml(clock)}</tspan>${
      suffix ? `<tspan font-size="21" font-weight="600" dx="6">${escapeXml(suffix)}</tspan>` : ""
    }
  </text>
  <text x="18" y="157" font-family="${FONT}" font-size="17" font-weight="500" fill="${t.muted}">${escapeXml(truncate(detail, detailMax))}</text>
  <text x="302" y="157" text-anchor="end" font-family="${FONT}" font-size="17" font-weight="600" fill="${t.muted}">${escapeXml(offset)}</text>
  ${
    dayTag
      ? `<rect x="${tagX}" y="138" width="${tagWidth}" height="26" rx="13" fill="${t.text}" fill-opacity="0.1"/>
  <text x="${tagX + tagWidth / 2}" y="156" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="600" fill="${t.text}">${escapeXml(dayTag)}</text>`
      : ""
  }
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** A dashed "add" card the size of a slim card. */
export function slimAddCard(label: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">
  <rect x="2" y="2" width="316" height="176" rx="22" fill="#8A9BB5" fill-opacity="0.08" stroke="#8A9BB5" stroke-width="3" stroke-dasharray="10 9"/>
  <circle cx="160" cy="72" r="24" fill="#8A9BB5" fill-opacity="0.18"/>
  <path d="M160 61 v22 M149 72 h22" stroke="#5B6B82" stroke-width="4.5" stroke-linecap="round"/>
  <text x="160" y="132" text-anchor="middle" font-family="${FONT}" font-size="21" font-weight="600" fill="#5B6B82">${escapeXml(label)}</text>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export type SideClock = {
  city: string;
  iso2?: string;
  time: string;
  /** Such as "Today · +5h". */
  note: string;
  day: boolean;
};

/** A small sun or moon centred on (x, y), drawn in `color` for the moon on a light card. */
function skyMark(x: number, y: number, r: number, day: boolean, id: string, moonColor: string) {
  if (day) {
    return `<circle cx="${x}" cy="${y}" r="${r * 1.7}" fill="#FFD54A" opacity="0.28"/><circle cx="${x}" cy="${y}" r="${r}" fill="#FFC107"/>`;
  }
  return `<mask id="${id}"><rect x="${x - r * 2}" y="${y - r * 2}" width="${r * 4}" height="${r * 4}" fill="#fff"/><circle cx="${x + r * 0.55}" cy="${y - r * 0.5}" r="${r * 0.95}" fill="#000"/></mask>
  <circle cx="${x}" cy="${y}" r="${r}" fill="${moonColor}" mask="url(#${id})"/>`;
}

/**
 * A wide 640×360 card for the Primary section: the primary city's clock large on the left and,
 * past a thin line, up to two favorites stacked on the right, as the widget shows them.
 */
export function primaryCard(primary: CardInput, side: SideClock[]) {
  const t = primary.day ? DAY : NIGHT;
  const [clock, suffix] = primary.time.split(" ");
  const flag = flagFragment(primary.iso2, t.flagEdge, { x: 30, y: 33, w: 39, h: 26 }, "wc-flag-p");
  const nameX = flag ? 81 : 30;
  const badgeWidth = primary.badge ? primary.badge.length * 8.2 + 26 : 0;

  const sideRows = side.slice(0, 2).map((c, i) => {
    const top = 34 + i * 150;
    const [sClock, sSuffix] = c.time.split(" ");
    const sFlag = flagFragment(c.iso2, t.flagEdge, { x: 420, y: top + 2, w: 27, h: 18 }, `wc-flag-${i}`);
    const sNameX = sFlag ? 456 : 420;
    return `${sFlag}
  <text x="${sNameX}" y="${top + 17}" font-family="${FONT}" font-size="19" font-weight="700" fill="${t.text}">${escapeXml(truncate(c.city, sFlag ? 12 : 14))}</text>
  ${skyMark(604, top + 10, 8, c.day, `wc-moon-${i}`, t.text)}
  <text x="418" y="${top + 82}" font-family="${FONT}" fill="${t.text}">
    <tspan font-size="50" font-weight="600" letter-spacing="-1">${escapeXml(sClock)}</tspan>${
      sSuffix ? `<tspan font-size="18" font-weight="600" dx="5">${escapeXml(sSuffix)}</tspan>` : ""
    }
  </text>
  <text x="420" y="${top + 114}" font-family="${FONT}" font-size="16" font-weight="500" fill="${t.muted}">${escapeXml(c.note)}</text>`;
  });
  const sideContent = side.length
    ? sideRows.join("\n") +
      (side.length > 1
        ? `<line x1="420" y1="172" x2="612" y2="172" stroke="${t.muted}" stroke-opacity="0.3" stroke-width="1.5"/>`
        : "")
    : `<text x="516" y="172" text-anchor="middle" font-family="${FONT}" font-size="18" font-weight="600" fill="${t.muted}">Star cities to</text>
  <text x="516" y="196" text-anchor="middle" font-family="${FONT}" font-size="18" font-weight="600" fill="${t.muted}">show them here</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="wc-bg" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="${t.bg[0]}"/>
      <stop offset="1" stop-color="${t.bg[1]}"/>
    </linearGradient>
  </defs>
  <rect x="1" y="1" width="638" height="358" rx="30" fill="url(#wc-bg)" stroke="${t.edge}" stroke-width="2"/>
  ${flag}
  <text x="${nameX}" y="55" font-family="${FONT}" font-size="26" font-weight="700" fill="${t.text}">${escapeXml(truncate(primary.city, flag ? 14 : 17))}</text>
  ${skyMark(354, 46, 14, primary.day, "wc-moon-p", t.text)}
  <text x="26" y="212" font-family="${FONT}" fill="${t.text}">
    <tspan font-size="96" font-weight="600" letter-spacing="-3">${escapeXml(clock)}</tspan>${
      suffix ? `<tspan font-size="30" font-weight="600" dx="8">${escapeXml(suffix)}</tspan>` : ""
    }
  </text>
  <text x="30" y="270" font-family="${FONT}" font-size="21" font-weight="500" fill="${t.muted}">${escapeXml(primary.bottom)}</text>
  ${
    primary.badge
      ? `<rect x="30" y="296" width="${badgeWidth}" height="28" rx="14" fill="${t.badgeBg}"/>
  <text x="${30 + badgeWidth / 2}" y="315" text-anchor="middle" font-family="${FONT}" font-size="12.5" font-weight="700" letter-spacing="1.2" fill="${t.badgeText}">${escapeXml(primary.badge)}</text>`
      : ""
  }
  <line x1="392" y1="34" x2="392" y2="326" stroke="${t.muted}" stroke-opacity="0.35" stroke-width="2"/>
  ${sideContent}
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
