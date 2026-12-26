import type { ParcelExtras, RouteStop, Warehouse } from "../api/details";
import type { Parcel } from "../api/parcels";
import { formatMoney, formatNumber, formatPhone, formatShortDate, openingState, party } from "../utils/format";
import { IconName, ICONS } from "./icons";
import { statusBadge, Tone } from "./statuses";
import { escapeXml, rect, text, textWidth, wrap } from "./svg";
import { PointKind, pointKind } from "../utils/point";

export type Appearance = "light" | "dark";

const THEMES = {
  dark: {
    fg: "#FFFFFF",
    secondary: "#B8B8B8",
    muted: "#8C8C8C",
    surface: "#FFFFFF",
    tones: { green: "#A2F5A6", blue: "#6FAAF0", orange: "#F7B955", red: "#FF8078", gray: "#C4C4C4" },
  },
  light: {
    fg: "#1C1C1E",
    secondary: "#55555A",
    muted: "#85858A",
    surface: "#000000",
    tones: { green: "#1A7F37", blue: "#1C66C9", orange: "#A86200", red: "#C9352B", gray: "#5F5F64" },
  },
};

// Layout units are 2x design pixels
const WIDTH = 1420;
const LEFT_WIDTH = 971;
const RIGHT_X = 1019;
const RIGHT_WIDTH = WIDTH - RIGHT_X;
const SECOND_X = 502;
// The tallest card that fits the Raycast window without scrolling
const MAX_HEIGHT = 700;
// Secondary lines under names and amounts, the same size as the dates of the route
const SUBTEXT_SIZE = 24;
const SUBTEXT_LINE = 34;
// The system font draws large bold text about 11% narrower than estimated
const TITLE_WIDTH = (LEFT_WIDTH - 40) / 0.89;
// Baseline of the first line in the right column
const ROUTE_TOP = 134;
// Vertical rhythm of the route timeline
const STOP_LINE = 34;
const STOP_GAP = 16;
// A longer full route is split into two columns
const COLUMN_STOPS = 6;
const COLUMN_GAP = 40;
// The full route screen has room to spare, so the gaps between its stops grow to fill it
const ROUTE_Y = 140;
const ROUTE_HEIGHT = 680;
const ROUTE_MAX_GAP = 60;
const STOP_HEIGHT = 68;

export interface CardOptions {
  parcel: Parcel;
  extras?: ParcelExtras;
  // Returns a data URI: an SVG image cannot load files by path
  pointImage: (kind: PointKind) => string;
  appearance: Appearance;
  now?: Date;
}

function icon(name: IconName, x: number, y: number, size: number, color: string): string {
  return `<g transform="translate(${x} ${y}) scale(${size / 24})">${ICONS[name].replace(/currentColor/g, color)}</g>`;
}

const RECENT_STOPS = 4;

// The "label created" event is dropped once the parcel has real movement
export function routeStops(route: RouteStop[]): RouteStop[] {
  return route.length > 1 ? route.filter((stop) => stop.event !== "CreateID") : route;
}

// A window of four stops that holds the current one and the next planned one, if any
export function recentStops(route: RouteStop[]) {
  const current = route.filter((stop) => stop.state !== "future").length - 1;
  const end = Math.min(route.length, Math.max(current + 2, RECENT_STOPS));
  const start = Math.max(0, end - RECENT_STOPS);
  return { stops: route.slice(start, end), hasEarlier: start > 0 };
}

interface RouteOptions {
  parcel: Parcel;
  stops: RouteStop[];
  appearance: Appearance;
  x: number;
  y: number;
  width: number;
  hasEarlier?: boolean;
  // Index of the current stop within `stops`, when they are only a part of the route
  currentIndex?: number;
  gap?: number;
}

// Returns the elements of the timeline and the y coordinate below it
function timeline({ parcel, stops, appearance, x, y, width, hasEarlier, currentIndex, gap = STOP_GAP }: RouteOptions) {
  const { fg, secondary, muted, surface, tones } = THEMES[appearance];
  const out: string[] = [];
  const current = currentIndex ?? stops.filter((stop) => stop.state !== "future").length - 1;
  const accent = parcel.stage === "received" ? tones.green : tones.blue;
  const dotX = x + 12;
  const textX = x + 40;
  const textMax = width - 56;
  let previousDot: number | undefined;
  let line = y;

  // A line fading upwards hints at the earlier stops
  if (hasEarlier) {
    line += 24;
    const bottom = line - 24;
    const top = bottom - 30;
    out.push(
      `<linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="0" y1="${top}" x2="0" y2="${bottom}"><stop offset="0" stop-color="${surface}" stop-opacity="0"/><stop offset="1" stop-color="${surface}" stop-opacity="0.25"/></linearGradient>`,
      `<rect x="${dotX - 1}" y="${top}" width="2" height="${bottom - top}" fill="url(#fade)"/>`,
    );
  }

  stops.forEach((stop, index) => {
    const isCurrent = index === current;
    const dotY = line - 10;
    if (previousDot !== undefined) {
      out.push(
        `<path d="M${dotX} ${previousDot + 16}V${dotY - 16}" stroke="${surface}" stroke-opacity="0.25" stroke-width="2"/>`,
      );
    }
    previousDot = dotY;

    if (isCurrent) {
      out.push(`<circle cx="${dotX}" cy="${dotY}" r="13" fill="none" stroke="${accent}" stroke-width="6"/>`);
      out.push(`<circle cx="${dotX}" cy="${dotY}" r="4" fill="${accent}"/>`);
    } else {
      out.push(`<circle cx="${dotX}" cy="${dotY}" r="5" fill="${stop.state === "future" ? muted : fg}"/>`);
    }

    // The final event only needs to say that the parcel is received
    const description = stop.description.startsWith("Отримано") ? "Отримано" : stop.description;
    const titleColor = isCurrent ? accent : stop.state === "future" ? muted : fg;
    for (const value of wrap(description, 28, textMax, 2, isCurrent)) {
      out.push(text(textX, line, value, { size: 28, color: titleColor, bold: isCurrent }));
      line += STOP_LINE;
    }
    const city = stop.side === "sender" ? parcel.from : stop.side === "recipient" ? parcel.to : undefined;
    const time = stop.time && formatShortDate(stop.time, true);
    const full = [time, city].filter(Boolean).join(" · ");
    const meta = textWidth(full, 24) <= textMax ? full : (time ?? city);
    if (meta) {
      line += 4;
      out.push(text(textX, line, wrap(meta, 24, textMax, 1)[0], { size: 24, color: secondary }));
      line += 30;
    }
    line += gap;
  });

  // Ends right under the last line of text
  return { out, bottom: line - gap - 22 };
}

// Side margin so that nothing touching the edges, such as the current stop ring, gets clipped
const BLEED = 6;

function document(width: number, height: number, body: string[]): string {
  const scale = Math.min(1, MAX_HEIGHT / height) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width * scale}" height="${height * scale}" viewBox="${-BLEED} 0 ${width + BLEED * 2} ${height}" font-family="-apple-system, system-ui, 'Segoe UI', sans-serif">${body.join("")}</svg>`;
}

// The whole route on its own screen
export function routeCard({
  parcel,
  route,
  appearance,
}: {
  parcel: Parcel;
  route: RouteStop[];
  appearance: Appearance;
}) {
  const { fg } = THEMES[appearance];
  const title = wrap(parcel.description ?? formatNumber(parcel.number), 40, WIDTH, 1, true)[0];
  const stops = routeStops(route);
  const current = stops.filter((stop) => stop.state !== "future").length - 1;
  const perColumn = stops.length > COLUMN_STOPS ? Math.ceil(stops.length / 2) : COLUMN_STOPS;
  const columnWidth = stops.length > COLUMN_STOPS ? (WIDTH - COLUMN_GAP) / 2 : WIDTH;
  const rows = Math.max(1, Math.min(perColumn, stops.length));
  const gap = Math.max(STOP_GAP, Math.min(ROUTE_MAX_GAP, Math.floor((ROUTE_HEIGHT - ROUTE_Y) / rows) - STOP_HEIGHT));
  const columns = [stops.slice(0, perColumn), stops.slice(perColumn)]
    .filter((column) => column.length > 0)
    .map((column, index) =>
      timeline({
        parcel,
        stops: column,
        appearance,
        x: index * (columnWidth + COLUMN_GAP),
        y: ROUTE_Y,
        width: columnWidth,
        currentIndex: current - index * perColumn,
        gap,
      }),
    );

  return document(WIDTH, Math.ceil(Math.max(ROUTE_Y, ...columns.map((column) => column.bottom)) + 8), [
    text(0, 44, title, { size: 40, color: fg, bold: true }),
    ...columns.flatMap((column) => column.out),
  ]);
}

function pointName(warehouse: Warehouse | undefined, fallback: string | undefined) {
  // "м. Київ, Відділення №5 (до 200 кг): вул. Федорова, 32" -> name and street
  const source = (warehouse?.name || fallback || "").replace(/^(?:м|с|смт|с-ще)\.\s[^,:]+,\s*/, "");
  const [title, ...rest] = source.split(":");
  return { name: title.replace(/\s*\([^)]*\)|\s*["«“]Нова\s*Пошта["»”]/gi, "").trim(), street: rest.join(":").trim() };
}

export function parcelCard({ parcel, extras, pointImage, appearance, now }: CardOptions): string {
  const theme = THEMES[appearance];
  const { fg, secondary, muted, surface, tones } = theme;
  const out: string[] = [];
  const kind = pointKind(parcel, extras?.destination?.name);
  const isPostomat = kind === "postomat";
  const isDoor = kind === "address";
  const label = (x: number, y: number, value: string) =>
    text(x, y, value, { size: 24, color: muted, weight: 600, spacing: 3 });

  // Status badge
  const badge = statusBadge(parcel.statusCode, isPostomat, parcel.status);
  const badgeText = badge.icon ? 77 : 28;
  const [badgeLabel] = wrap(badge.label, 36, 560, 1);
  const badgeWidth = badgeText + textWidth(badgeLabel, 36) * 0.89 + 26;
  const color: string = tones[badge.tone as Tone];
  out.push(rect(0, 0, badgeWidth, 72, 14, color, 0.16));
  if (badge.icon) out.push(icon(badge.icon, 15, 15, 42, color));
  out.push(text(badgeText, 48, badgeLabel, { size: 36, color }));

  const inProgress = parcel.stage === "transit" || parcel.stage === "created";
  const hint =
    inProgress && parcel.expected
      ? `Expected ${formatShortDate(parcel.expected)}`
      : parcel.stage === "waiting" && parcel.autoReturn
        ? `Returns ${formatShortDate(parcel.autoReturn)}`
        : "";
  if (hint) {
    out.push(icon("clock", badgeWidth + 36, 17, 38, muted));
    out.push(text(badgeWidth + 90, 48, hint, { size: 34, color: fg }));
  }

  // Tracking number with the last four digits highlighted
  const number = formatNumber(parcel.number);
  out.push(rect(RIGHT_X, 0, RIGHT_WIDTH, 72, 14, surface, 0.08));
  out.push(
    `<text x="${RIGHT_X + RIGHT_WIDTH / 2}" y="48" font-size="36" text-anchor="middle" fill="${secondary}">${escapeXml(
      number.slice(0, -4),
    )}<tspan fill="${fg}" font-weight="700">${escapeXml(number.slice(-4))}</tspan></text>`,
  );

  // Title
  const titleY = 144;
  out.push(
    text(0, titleY, wrap(parcel.description ?? number, 52, TITLE_WIDTH, 1, true)[0], {
      size: 52,
      color: fg,
      bold: true,
    }),
  );

  // Delivery point
  const panelY = titleY + 46;
  const destination = extras?.destination;
  const point = pointName(destination, parcel.address);
  const address = isDoor
    ? (parcel.address ?? parcel.to ?? "")
    : (destination?.address ?? [parcel.to, point.street].filter(Boolean).join(", "));
  const textX = 148;
  const textMax = LEFT_WIDTH - textX - 30;
  const [addressLine] = wrap(address, 28, textMax, 1);
  const panelHeight = 172;
  out.push(rect(0, panelY, LEFT_WIDTH, panelHeight, 28, surface, 0.05));
  out.push(label(32, panelY + 48, "DELIVERY POINT"));
  // The illustrations have their own padding, so they sit closer to the edges than the text
  out.push(`<image x="24" y="${panelY + 58}" width="108" height="108" xlink:href="${pointImage(kind)}"/>`);

  // Opening hours share the line with the name of the point. Postomats work around the clock
  const state = isPostomat
    ? { isOpen: true, note: "24/7" }
    : openingState(isDoor ? undefined : destination?.schedule, now);
  const stateTitle = state?.isOpen ? "Open" : "Closed";
  const stateWidth = state ? textWidth(stateTitle, 24) + 38 + textWidth(state.note, 24) : 0;
  const titleMax = textMax - (state ? stateWidth + 24 : 0);
  const [pointTitle] = wrap(isDoor ? "Courier Delivery" : point.name || parcel.to || "Unknown", 32, titleMax, 1, true);
  const pointWidth = textWidth(pointTitle, 32, true);
  out.push(text(textX, panelY + 98, pointTitle, { size: 32, color: fg, bold: true, length: pointWidth }));
  if (state) {
    const x = textX + pointWidth + 24;
    const gap = textWidth(stateTitle, 24) + 14;
    out.push(text(x, panelY + 98, stateTitle, { size: 24, color: state.isOpen ? tones.green : tones.red }));
    out.push(text(x + gap, panelY + 98, "·", { size: 24, color: muted }));
    out.push(text(x + gap + 24, panelY + 98, state.note, { size: 24, color: secondary }));
  }
  if (addressLine) out.push(text(textX, panelY + 138, addressLine, { size: 28, color: secondary }));

  // People
  let y = panelY + panelHeight + 72;
  const people = [
    { x: 0, title: "SENDER", ...party(parcel.sender, parcel.senderContact), phone: parcel.senderPhone },
    {
      x: SECOND_X,
      title: "RECIPIENT",
      ...party(parcel.recipient, parcel.recipientContact),
      phone: parcel.recipientPhone,
    },
  ];
  // Amounts listed under the delivery cost
  const costNotes = [
    parcel.declaredValue && `Declared value: ${formatMoney(parcel.declaredValue)}`,
    parcel.cashOnDelivery && `Cash on delivery: ${formatMoney(parcel.cashOnDelivery)}`,
  ].filter((value): value is string => !!value);
  // Every line beyond the basic layout is taken out of the two section gaps, so the card keeps its height
  const extraLines = (people.some((person) => person.contact) ? 1 : 0) + Math.max(0, costNotes.length - 1);
  const squeeze = (extraLines * SUBTEXT_LINE) / 2;
  y -= squeeze;
  let peopleBottom = y;
  for (const person of people) {
    out.push(label(person.x, y, person.title));
    let line = y + 44;
    out.push(text(person.x, line, wrap(person.name ?? "Unknown", 28, 460, 1)[0], { size: 28, color: fg }));
    for (const value of [person.contact, person.phone && formatPhone(person.phone)]) {
      if (!value) continue;
      line += SUBTEXT_LINE;
      out.push(text(person.x, line, wrap(value, SUBTEXT_SIZE, 460, 1)[0], { size: SUBTEXT_SIZE, color: secondary }));
    }
    peopleBottom = Math.max(peopleBottom, line);
  }

  // Parcel and payment
  y = peopleBottom + 76 - squeeze;
  if (parcel.weight !== undefined) {
    out.push(label(0, y, "PARCEL"));
    out.push(text(0, y + 44, `${parcel.weight} kg`, { size: 28, color: fg }));
  }
  out.push(label(SECOND_X, y, "DELIVERY COST"));

  const cost = parcel.deliveryCost === undefined ? "Not specified" : formatMoney(parcel.deliveryCost);
  const costWidth = textWidth(cost, 28);
  out.push(text(SECOND_X, y + 44, cost, { size: 28, color: fg, length: costWidth }));
  const payment = ["Paid", "Payed"].includes(parcel.paymentStatus ?? "")
    ? { value: "Paid", color: tones.green, isPaid: true }
    : parcel.paymentStatus === "NeedPayment"
      ? { value: "Not paid", color: tones.red, isPaid: false }
      : undefined;
  if (payment) {
    const x = SECOND_X + costWidth + 14;
    // The left padding of the check mark matches the space above and below it
    const textX = payment.isPaid ? 39 : 13;
    const labelWidth = textWidth(payment.value, 24);
    out.push(rect(x, y + 14, textX + labelWidth + 13, 42, 8, payment.color, 0.16));
    if (payment.isPaid) {
      out.push(
        `<path d="M${x + 15} ${y + 35}l5 5 10-11" fill="none" stroke="${payment.color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
    out.push(text(x + textX, y + 43, payment.value, { size: 24, color: payment.color, length: labelWidth }));
  }
  costNotes.forEach((value, index) =>
    out.push(text(SECOND_X, y + 44 + (index + 1) * SUBTEXT_LINE, value, { size: SUBTEXT_SIZE, color: secondary })),
  );
  const leftBottom = y + 52 + costNotes.length * SUBTEXT_LINE;

  // Origin and route
  let routeY = ROUTE_TOP;
  const origin = extras?.origin;
  const originPoint = pointName(origin, parcel.originAddress);
  const originTitle = originPoint.name || parcel.from || "";
  if (originTitle) {
    out.push(
      text(RIGHT_X, routeY, wrap(originTitle, 32, RIGHT_WIDTH, 1, true)[0], { size: 32, color: fg, bold: true }),
    );
    const originAddress = origin?.address ?? [parcel.from, originPoint.street].filter(Boolean).join(", ");
    for (const value of wrap(originAddress, 28, RIGHT_WIDTH, 2)) {
      routeY += 40;
      out.push(text(RIGHT_X, routeY, value, { size: 28, color: secondary }));
    }
    routeY += 56;
  }

  const recent = recentStops(routeStops(extras?.route ?? []));
  const list = timeline({ parcel, appearance, x: RIGHT_X, y: routeY, width: RIGHT_WIDTH, ...recent });
  out.push(...list.out);

  const height = Math.ceil(Math.max(leftBottom, list.bottom) + 8);
  return document(WIDTH, height, out);
}
