// Pure SVG renderer shared by every list and lab/route-motion.
// Raycast draws the result as an image, so CSS animations inside it run without re-rendering.
export type RouteMotion = {
  seed: number;
  cycleMs: number;
  trail: number;
  weight: number;
  ping: number;
  lights: number;
  sweepMs: number;
  sweepWidth: number;
  lift: number;
  scatter: number;
  arriveMs: number;
  leaveMs: number;
};

export type RouteFocus = "main" | "secureCore" | "load" | "ip" | "netShield" | "client";

export type RouteView = {
  // Preview is a destination the user can choose. Nothing is connected to it.
  state: "Loading" | "Unknown" | "Preview" | "Connected" | "Connecting" | "Disconnected" | "Dropped";
  dark: boolean;
  focus?: RouteFocus;
  // Distinguish animation runs without restarting the same one on every render.
  motionId?: number;
  // Plays the connection animation once.
  arrived?: boolean;
  // Plays the disconnection animation once. Keep the previous hop count.
  left?: boolean;
  city?: string;
  country?: string;
  secureCore?: boolean;
  entry?: string;
  server?: string;
  load?: number;
  ip?: string;
  version?: string;
  // What to call the NetShield level at the exit. Defaults to the saved one.
  shield?: string;
};

// Tuned for Raycast’s tinted selection in both appearances.
export const brand = { light: "#6135ea", dark: "#ae96ff" };
// Raycast puts a wash of the tag color behind the small label.
export const tagText = { light: "#4c25c3", dark: "#d6caff" };
export const success = { light: "#12755c", dark: "#30c69c" };
export const danger = { light: "#c62b49", dark: "#ff8296" };
export const warning = { light: "#a84900", dark: "#ffab52" };
const text = { light: "#0c0c14", dark: "#ffffff" };
const weak = { light: "#53515c", dark: "#bfbcd0" };

type Point = [number, number];
type Curve = [Point, Point, Point, Point];

const WIDTH = 430;
// Shallow enough to leave room for the details below it.
const ORIGIN = 36;
const HEIGHT = 132;
const RADIUS = 829;
const TOP = 98;
const CENTER = TOP + RADIUS;
const mac: Point = [34, 118];
const exit: Point = [396, 118];
const middle: Point = [215, TOP];
const direct: Curve = [mac, [118, 25], [312, 25], exit];
const hops: Curve[] = [
  [mac, [66, 50], [150, 34], middle],
  [middle, [280, 34], [364, 50], exit],
];

// Status checks usually finish sooner. Only a slow one is worth animating.
const SWEEP_DELAY = 400;
const strongOut = "cubic-bezier(.19,1,.22,1)";
// The route arrives and leaves on the same curve.
const travel = "cubic-bezier(.24,.1,.22,1)";

const round = (value: number) => Math.round(value * 10) / 10;
const horizon = (x: number) => CENTER - Math.sqrt(RADIUS ** 2 - (x - 215) ** 2);
const escapeRe = /[&<>"]/;
function escape(value: string) {
  if (!escapeRe.test(value)) return value;
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// SVG text has no native ellipsis. Allow extra room for wide glyphs and keep
// combined characters intact. The Markdown description retains the full place.
// Lazily construct Intl.Segmenter only when a non-ASCII string can exceed the limit,
// so no-view commands and ASCII labels pay zero ICU initialization cost.
let graphemes: Intl.Segmenter | undefined;
const wideSegment = /[MWmw\p{Script=Han}\p{Extended_Pictographic}]/u;
function clip(value: string, limit: number) {
  // Even if every UTF-16 code unit were a wide grapheme (width 2), it fits.
  if (value.length * 2 <= limit) return value;
  let width = 0;
  let end = 0;
  let ascii = true;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      ascii = false;
      break;
    }
    width += code === 77 || code === 87 || code === 109 || code === 119 ? 2 : 1;
    if (width > limit) return value.slice(0, end).trimEnd() + "…";
    if (width < limit) end = i + 1;
  }
  if (ascii) return value;
  graphemes ??= new Intl.Segmenter();
  width = 0;
  end = 0;
  for (const { segment, index } of graphemes.segment(value)) {
    width += wideSegment.test(segment) ? 2 : 1;
    if (width > limit) return value.slice(0, end).trimEnd() + "…";
    if (width < limit) end = index + segment.length;
  }
  return value;
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// Trim a cubic curve so the line stops short of its endpoints.
function trim(curve: Curve, from: number, to: number) {
  const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const split = ([a, b, c, d]: Curve, t: number): [Curve, Curve] => {
    const ab = mix(a, b, t);
    const bc = mix(b, c, t);
    const cd = mix(c, d, t);
    const abc = mix(ab, bc, t);
    const bcd = mix(bc, cd, t);
    const point = mix(abc, bcd, t);
    return [
      [a, ab, abc, point],
      [point, bcd, cd, d],
    ];
  };
  const [start, ...rest] = split(split(curve, from)[1], (to - from) / (1 - from))[0].map((p) => p.map(round).join(" "));
  return `M${start}C${rest.join(" ")}`;
}

type StaticDot = {
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  dSeg: string;
  circleStr: string;
  nearExit: boolean;
  nearMid: boolean;
  bucketIndex: number;
};

type GroundAssets = {
  stops: string;
  prefixes: string[];
};

type RouteGeometry = {
  dots: StaticDot[];
  bucketD: string[];
  order: Uint8Array;
  limb: string;
  directPath: string;
  directDropLeft: string;
  directDropRight: string;
  hopPath0: string;
  hopPath1: string;
  hopsJoined: string;
  brandLight: GroundAssets;
  brandDark: GroundAssets;
  weakLight: GroundAssets;
  weakDark: GroundAssets;
  holesOff: string;
  holesOffMid: string;
  holesDirect: string;
  holesAll: string;
};

const cometLayers = [1, 0.84, 0.68, 0.52, 0.38, 0.24, 0.12];
const makeGroundAssets = (ground: string, bucketKeys: string[]): GroundAssets => ({
  stops: `<stop offset="0" stop-color="${ground}" stop-opacity="0"/><stop offset="0.25" stop-color="${ground}" stop-opacity="0.3"/><stop offset="0.5" stop-color="${ground}" stop-opacity="0.45"/><stop offset="0.75" stop-color="${ground}" stop-opacity="0.3"/><stop offset="1" stop-color="${ground}" stop-opacity="0"/>`,
  prefixes: bucketKeys.map((key) => `<path stroke="${ground}" ${key} d="`),
});

// Lazily precompute static globe dots and Bezier paths on first routeSVG() call
// so no-view commands importing only color constants pay zero startup cost.
let cachedGeometry: RouteGeometry | undefined;
function getGeometry(): RouteGeometry {
  if (cachedGeometry) return cachedGeometry;
  const dots: StaticDot[] = [];
  const bucketKeys: string[] = [];
  const bucketIndexByKey = new Map<string, number>();
  const depths = [5, 13, 23, 35, 50, 68];
  for (let row = 0; row < depths.length; row++) {
    const radius = RADIUS - depths[row];
    const step = (8 + row * 1.9) / radius;
    const r = round(0.8 + row * 0.09);
    const strokeWidth = round(r * 2);
    const rowAlpha = 0.75 - row * 0.1;
    const halfShift = (row % 2) / 2;
    for (let index = -40; index <= 40; index++) {
      const angle = (index + halfShift) * step;
      const x = 215 + radius * Math.sin(angle);
      const y = CENTER - radius * Math.cos(angle);
      const edge = 1 - (Math.abs(x - 215) / 200) ** 2;
      if (edge < 0.12 || y > ORIGIN + HEIGHT - 4) continue;
      if (Math.hypot(x - mac[0], y - mac[1]) < 17) continue;
      const rx = round(x);
      const ry = round(y);
      const opacity = round(rowAlpha * edge);
      const key = `stroke-width="${strokeWidth}" opacity="${opacity}"`;
      let bucketIndex = bucketIndexByKey.get(key);
      if (bucketIndex === undefined) {
        bucketIndex = bucketKeys.length;
        bucketIndexByKey.set(key, bucketIndex);
        bucketKeys.push(key);
      }
      dots.push({
        rawX: x,
        rawY: y,
        x: rx,
        y: ry,
        dSeg: `M${rx} ${ry}h.01`,
        circleStr: `<circle cx="${rx}" cy="${ry}" r="${r}" opacity="${opacity}"/>`,
        nearExit: Math.hypot(x - exit[0], y - exit[1]) < 17,
        nearMid: Math.hypot(x - middle[0], y - middle[1]) < 17,
        bucketIndex,
      });
    }
  }
  const hopPath0 = trim(hops[0], 0.075, 1 - 0.075);
  const hopPath1 = trim(hops[1], 0.075, 1 - 0.075);
  const holeMac = `<circle cx="${mac[0]}" cy="${mac[1]}" r="9"/>`;
  const holeExit = `<circle cx="${exit[0]}" cy="${exit[1]}" r="9"/>`;
  const holeMid = `<circle cx="${middle[0]}" cy="${middle[1]}" r="9"/>`;
  cachedGeometry = {
    dots,
    bucketD: new Array<string>(bucketKeys.length).fill(""),
    order: new Uint8Array(bucketKeys.length),
    limb: `M6 ${round(horizon(6))}A${RADIUS} ${RADIUS} 0 0 1 424 ${round(horizon(424))}`,
    directPath: trim(direct, 0.045, 1 - 0.045),
    directDropLeft: trim(direct, 0.045, 0.45),
    directDropRight: trim(direct, 0.55, 0.955),
    hopPath0,
    hopPath1,
    hopsJoined: hopPath0 + hopPath1,
    brandLight: makeGroundAssets(brand.light, bucketKeys),
    brandDark: makeGroundAssets(brand.dark, bucketKeys),
    weakLight: makeGroundAssets(weak.light, bucketKeys),
    weakDark: makeGroundAssets(weak.dark, bucketKeys),
    holesOff: holeMac,
    holesOffMid: holeMac + holeMid,
    holesDirect: holeMac + holeExit,
    holesAll: holeMac + holeExit + holeMid,
  };
  return cachedGeometry;
}

export function routeSVG(view: RouteView, motion: RouteMotion) {
  const geo = getGeometry();
  const { state } = view;
  // Without a tunnel there is no route or exit to draw, or to point at.
  const off = state === "Disconnected";
  const focus = off && view.focus !== "client" ? "main" : (view.focus ?? "main");
  const dark = view.dark;
  const purple = dark ? brand.dark : brand.light;
  const green = dark ? success.dark : success.light;
  const red = dark ? danger.dark : danger.light;
  const fg = dark ? text.dark : text.light;
  const muted = dark ? weak.dark : weak.light;
  const connected = state === "Connected";
  const connecting = state === "Connecting";
  const loading = state === "Loading";
  const preview = state === "Preview";
  const arriving = connected && !!view.arrived && focus === "main";
  const leaving = off && !!view.left && (view.focus ?? "main") === "main";
  const missingEntry = connected && view.secureCore === true && !view.entry;
  const hop = missingEntry || ((connected || connecting || preview) && !!view.entry);
  const ghost = connected && !hop && focus === "secureCore";
  const activeGround = connected || connecting || preview;
  const ground = activeGround ? purple : muted;
  const groundAssets = activeGround ? (dark ? geo.brandDark : geo.brandLight) : dark ? geo.weakDark : geo.weakLight;
  const connectingNext = connecting ? random(motion.seed) : undefined;
  let css = "";
  const animate = (name: string, frames: string, rule: string) => {
    css += `@keyframes ${name}{${frames}}.${name}{animation:${name} ${rule}}`;
  };

  // Label 0: This Mac (always present at [24, 147], anchor "start").
  const d0 =
    focus === "client" && view.version
      ? clip(`CLI ${view.version}`, 20)
      : view.shield && (!connected || focus !== "netShield")
        ? view.shield
        : off
          ? "No tunnel"
          : undefined;
  const w0 = Math.max(8 * 7.6, (d0 ? d0.length : 0) * 6.8) + 12;
  const x0a = 18;
  const x0b = x0a + w0;
  const y0b = d0 ? 169 : 154;

  // Keep the full exit country when it needs the line below the entry.
  const wideExit = hop && !!view.country && clip(view.country, 23) !== view.country;
  // Label 1: Secure Core entry (optional at [215, 127], anchor "middle").
  let t1: string | undefined;
  let d1: string | undefined;
  let x1a = 0;
  let x1b = 0;
  let y1b = 0;
  if (hop) {
    t1 = view.entry ? (wideExit ? "Via " : "") + clip(view.entry, 16) : "Entry unknown";
    d1 = wideExit || missingEntry ? undefined : "Entry";
  } else if (ghost) {
    t1 = "No entry server";
  }
  const hasMid = t1 !== undefined;
  if (t1 !== undefined) {
    const w1 = Math.max(t1.length * 7.6, (d1 ? d1.length : 0) * 6.8) + 12;
    x1a = 215 - w1 / 2;
    x1b = x1a + w1;
    y1b = d1 ? 149 : 134;
  }

  // Label 2: Exit (present whenever !off at [406, 147], anchor "end").
  const exitFocus = focus === "load" || focus === "ip" || focus === "netShield" ? focus : "main";
  let t2 = "";
  let d2: string | undefined;
  let x2a = 0;
  let x2b = 0;
  let y2b = 0;
  if (!off) {
    const country = view.country && clip(view.country, 34);
    const city = view.city && clip(view.city, 28);
    t2 = country ?? (loading ? "Checking…" : connecting ? "Finding server" : "Exit unknown");
    d2 = state === "Dropped" && country ? "Last exit" : city;
    if (connected && focus === "load" && view.load !== undefined) {
      t2 = `${view.load}% load`;
      d2 = view.server && clip(view.server, 28);
    }
    if (connected && focus === "ip" && view.ip) {
      if (view.ip.length > 15) {
        d2 = "IPv6 address";
      } else {
        t2 = view.ip;
        d2 = "Public IP";
      }
    }
    if (connected && focus === "netShield") d2 = view.shield ?? "NetShield saved";
    const w2 = Math.max(t2.length * 7.6, (d2 ? d2.length : 0) * 6.8) + 12;
    x2a = 406 - w2 + 6;
    x2b = x2a + w2;
    y2b = d2 ? 169 : 154;
  }

  // A dotted globe edge without continents. The CLI doesn’t report coordinates.
  const checkExit = !off;
  const staticDots = geo.dots;
  let globe = "";
  let life = "";
  if (loading) {
    // Sweeps away from this Mac.
    const next = random(motion.seed);
    const bins = new Map<number, string>();
    const scatterScale = motion.scatter * 120;
    for (let i = 0; i < staticDots.length; i++) {
      const dot = staticDots[i];
      if (dot.nearExit) continue;
      const rx = dot.rawX;
      const ry = dot.rawY;
      if (ry > 130) {
        if (rx > x0a && rx < x0b && ry < y0b) continue;
        if (rx > x2a && rx < x2b && ry < y2b) continue;
      }
      const bin = Math.floor((dot.x + (next() - 0.5) * scatterScale) / 14);
      bins.set(bin, (bins.get(bin) ?? "") + dot.circleStr);
    }
    animate(
      "wave",
      // Starts from the resting opacity, so a dot never dims before it lights up.
      `0%,${motion.sweepWidth}%,100%{opacity:.6;transform:none}${round(motion.sweepWidth / 2)}%{opacity:1;transform:translateY(${-motion.lift}px)}`,
      `${motion.sweepMs}ms ease-in-out infinite`,
    );
    const sweepSpan = motion.sweepMs * 0.66;
    for (const [bin, content] of bins) {
      const progress = Math.min(1, Math.max(0, (bin * 14 - 15) / 400));
      const delay = SWEEP_DELAY + progress * sweepSpan;
      globe += `<g class="wave" opacity=".6" style="animation-delay:${Math.round(delay)}ms">${content}</g>`;
    }
  } else {
    // Dots of one size and opacity share a path. Lists hold a drawing for every row.
    const { bucketD, order } = geo;
    const prefixes = groundAssets.prefixes;
    const pool: StaticDot[] | undefined = connectingNext && motion.lights > 0 ? [] : undefined;
    let orderLen = 0;
    for (let i = 0; i < staticDots.length; i++) {
      const dot = staticDots[i];
      if (checkExit && dot.nearExit) continue;
      if (hasMid && dot.nearMid) continue;
      const rx = dot.rawX;
      const ry = dot.rawY;
      if (ry > 130) {
        if (rx > x0a && rx < x0b && ry < y0b) continue;
        if (checkExit && rx > x2a && rx < x2b && ry < y2b) continue;
      }
      if (hasMid && rx > x1a && rx < x1b && ry > 110 && ry < y1b) continue;
      if (pool) pool.push(dot);
      const bi = dot.bucketIndex;
      const prev = bucketD[bi];
      if (!prev) order[orderLen++] = bi;
      bucketD[bi] = prev + dot.dSeg;
    }
    for (let i = 0; i < orderLen; i++) {
      const bi = order[i];
      globe += `${prefixes[bi]}${bucketD[bi]}"/>`;
      bucketD[bi] = "";
    }
    if (pool && connectingNext) {
      animate(
        "light",
        "0%,60%{opacity:0}78%{opacity:1}100%{opacity:0}",
        `${motion.cycleMs * 1.7}ms ease-in-out infinite`,
      );
      for (let i = 0; i < motion.lights && pool.length; i++) {
        const dot = pool.splice(Math.floor(connectingNext() * pool.length), 1)[0];
        const delay = Math.round(connectingNext() * motion.cycleMs * 1.7);
        life += `<circle class="light" cx="${dot.x}" cy="${dot.y}" r="1.7" opacity="0" style="animation-delay:-${delay}ms"/>`;
      }
      life = `<g fill="${purple}">${life}</g>`;
    }
  }

  const limb = geo.limb;
  const stops = groundAssets.stops;

  // Expanding ring. Hidden at rest, so a still frame stays accurate.
  const ping = ([x, y]: Point, name: string, color: string) =>
    motion.ping > 0
      ? `<circle class="${name}" cx="${x}" cy="${y}" r="${round(7 + motion.ping)}" stroke="${color}" stroke-width="1.5" opacity="0"/>`
      : "";
  // The ring expands on a strong curve, but fades evenly so it stays visible.
  const pingFrames = (from: number, to = Math.min(100, from + 24)) =>
    `0%,${from}%{opacity:0;transform:scale(.35)}${from + 2}%{opacity:.7;animation-timing-function:ease}${to}%,100%{opacity:0;transform:none}`;
  const comet = (path: string, name: string, start: number, end: number, color: string) => {
    // Stacked dashes share one head, so the tail fades out.
    let layers = "";
    for (let i = 0; i < cometLayers.length; i++) {
      const dash = round(Math.max(2, motion.trail * cometLayers[i]));
      animate(
        `${name}${i}`,
        `0%,${start}%{stroke-dashoffset:${dash}}${end}%,100%{stroke-dashoffset:${round(dash - 100 - motion.trail)}}`,
        `${motion.cycleMs}ms cubic-bezier(.45,0,.55,1) infinite`,
      );
      layers += `<path class="${name}${i}" d="${path}" pathLength="100" stroke-dasharray="${dash} 400" stroke-dashoffset="${dash}" stroke-opacity="${round(0.1 + i * 0.1)}"/>`;
    }
    return `<g stroke="${color}" stroke-width="${round(motion.weight)}" stroke-linecap="butt">${layers}</g>`;
  };

  // When the head of the trail reaches its target, as a percentage of the cycle.
  const landing = (start: number, end: number) =>
    round(start + (end - start) * (1 - Math.sqrt((1 - 100 / (100 + motion.trail)) / 2)));

  let line = "";
  if (connected) {
    if (hop) {
      const duration = Math.round(motion.arriveMs / 2);
      if (arriving) animate("draw", "from{stroke-dashoffset:101}", `${duration}ms ${travel} backwards`);
      const r0 = arriving
        ? ' class="draw" pathLength="100" stroke-dasharray="101 102" style="animation-delay:0ms"'
        : "";
      const r1 = arriving
        ? ` class="draw" pathLength="100" stroke-dasharray="101 102" style="animation-delay:${duration}ms"`
        : "";
      line = `<path d="${geo.hopPath0}" stroke-opacity=".16" stroke-width="9"${r0}/><path d="${geo.hopPath0}" stroke-width="2.5"${r0}/><path d="${geo.hopPath1}" stroke-opacity=".16" stroke-width="9"${r1}/><path d="${geo.hopPath1}" stroke-width="2.5"${r1}/>`;
    } else {
      const duration = Math.round(motion.arriveMs);
      if (arriving) animate("draw", "from{stroke-dashoffset:101}", `${duration}ms ${travel} backwards`);
      const reveal = arriving
        ? ' class="draw" pathLength="100" stroke-dasharray="101 102" style="animation-delay:0ms"'
        : "";
      line = `<path d="${geo.directPath}" stroke-opacity=".16" stroke-width="9"${reveal}/><path d="${geo.directPath}" stroke-width="2.5"${reveal}/>`;
    }
    line = `<g stroke="url(#line)" opacity="${focus === "main" || focus === "secureCore" ? 1 : 0.55}">${line}</g>`;
  } else if (state === "Dropped") {
    line = `<path d="${geo.directDropLeft}" stroke="${muted}" stroke-width="2"/><path d="${geo.directDropRight}" stroke="${muted}" stroke-opacity=".45" stroke-width="2" stroke-dasharray=".1 7"/><path d="m210 43 10 10m0-10-10 10" stroke="${red}" stroke-width="2.5"/>`;
  } else if (preview || (connecting && hop)) {
    const d = hop ? geo.hopsJoined : geo.directPath;
    line = `<path d="${d}" stroke="${purple}" stroke-opacity="${preview ? 0.75 : 0.45}" stroke-width="2" stroke-dasharray=".1 8"/>`;
    if (connecting) {
      line +=
        comet(geo.hopPath0, "out", 0, 47, purple) +
        comet(geo.hopPath1, "on", 47, 94, purple) +
        ping(exit, "land", purple);
      animate("land", pingFrames(landing(47, 94)), `${motion.cycleMs}ms ${strongOut} infinite`);
    }
  } else if (connectingNext) {
    line = `<path d="${geo.directPath}" stroke="${purple}" stroke-opacity=".45" stroke-width="2" stroke-dasharray=".1 8"/>`;
    line += comet(geo.directPath, "out", 0, 94, purple) + ping(exit, "land", purple);
    animate("land", pingFrames(landing(0, 94)), `${motion.cycleMs}ms ${strongOut} infinite`);
  } else if (loading) {
    animate(
      "glint",
      `0%{stroke-dashoffset:26}${Math.min(96, 66 + motion.sweepWidth / 2)}%,100%{stroke-dashoffset:-102}`,
      `${motion.sweepMs}ms ease-in-out ${SWEEP_DELAY}ms infinite`,
    );
    line = `<g mask="url(#holes)"><path class="glint" d="${limb}" pathLength="100" stroke="url(#glint)" stroke-width="2" stroke-dasharray="26 400" stroke-dashoffset="26" stroke-linecap="butt"/></g>`;
  } else if (leaving) {
    // The route returns to this Mac, last hop first. It rests hidden, so a still frame shows no route.
    const twoHops = view.secureCore || !!view.entry;
    const lag = twoHops ? motion.leaveMs * 0.3 : 0;
    animate("leave", "from{stroke-dashoffset:0}", `${Math.round(motion.leaveMs - lag)}ms ${travel} backwards`);
    animate("gone", "from{opacity:1}", `${Math.round(motion.leaveMs * 0.4)}ms ease backwards`);
    if (twoHops) {
      const h0 = `class="leave" pathLength="100" stroke-dasharray="101 110" stroke-dashoffset="104" style="animation-delay:${Math.round(lag)}ms"`;
      const h1 =
        'class="leave" pathLength="100" stroke-dasharray="101 110" stroke-dashoffset="104" style="animation-delay:0ms"';
      line = `<path d="${geo.hopPath0}" stroke-opacity=".16" stroke-width="9" ${h0}/><path d="${geo.hopPath0}" stroke-width="2.5" ${h0}/><path d="${geo.hopPath1}" stroke-opacity=".16" stroke-width="9" ${h1}/><path d="${geo.hopPath1}" stroke-width="2.5" ${h1}/>`;
    } else {
      const h0 =
        'class="leave" pathLength="100" stroke-dasharray="101 110" stroke-dashoffset="104" style="animation-delay:0ms"';
      line = `<path d="${geo.directPath}" stroke-opacity=".16" stroke-width="9" ${h0}/><path d="${geo.directPath}" stroke-width="2.5" ${h0}/>`;
    }
    line = `<g stroke="url(#line)">${line}</g><g class="gone" opacity="0"><circle cx="${exit[0]}" cy="${exit[1]}" r="14" fill="${green}" fill-opacity=".16"/><circle cx="${exit[0]}" cy="${exit[1]}" r="7" fill="${green}"/></g>`;
    if (twoHops)
      line += `<g class="gone" opacity="0" style="animation-delay:${Math.round(lag)}ms"><circle cx="${middle[0]}" cy="${middle[1]}" r="8" stroke="${purple}" stroke-width="2.5"/><circle cx="${middle[0]}" cy="${middle[1]}" r="2.5" fill="${purple}"/></g>`;
  } else if (!off)
    line = `<path d="${geo.directPath}" stroke="${muted}" stroke-opacity=".6" stroke-width="2" stroke-dasharray=".1 8"/>`;

  const dim = (key: RouteFocus) => (focus === "main" || focus === key ? 1 : 0.4);
  const point = ([x, y]: Point, r: number, attributes: string) =>
    `<circle cx="${x}" cy="${y}" r="${r}" ${attributes}/>`;
  let points = `<g opacity="${dim("client")}">${focus === "client" ? point(mac, 13, `stroke="${fg}" stroke-opacity=".35" stroke-width="1.5"`) : ""}${point(mac, 6, `stroke="${fg}" stroke-width="2"`)}</g>`;
  if (ghost || missingEntry) points += point(middle, 8, `stroke="${muted}" stroke-width="2" stroke-dasharray="3 3.28"`);
  else if (hop)
    points += `<g opacity="${dim("secureCore")}">${focus === "secureCore" ? point(middle, 15, `stroke="${purple}" stroke-opacity=".45" stroke-width="1.5"`) : ""}${point(middle, 8, `stroke="${purple}" stroke-width="2.5"`)}${point(middle, 2.5, `fill="${purple}"`)}</g>`;
  const [ex, ey] = exit;
  const ring = (load: number) =>
    point(exit, 15, `stroke="${muted}" stroke-opacity=".25" stroke-width="4"`) +
    point(
      exit,
      15,
      `stroke="${purple}" stroke-width="4" stroke-linecap="butt" pathLength="100" stroke-dasharray="${load} 100" transform="rotate(-90 ${ex} ${ey})"`,
    );
  let end: string;
  if (preview)
    end = (view.load !== undefined ? ring(view.load) : "") + point(exit, 6, `stroke="${purple}" stroke-width="2.5"`);
  else if (!connected) {
    const color = connecting ? purple : state === "Dropped" ? red : muted;
    end = point(
      exit,
      6,
      `stroke="${color}" stroke-width="2"${state !== "Dropped" ? ' stroke-dasharray="3 3.28"' : ""}${connecting ? ' class="wait"' : ""}`,
    );
  } else if (focus === "netShield")
    end = `<path d="M${ex} ${ey - 15}l12 4.5v9.5c0 7-5 12-12 15-7-3-12-8-12-15v-9.5Z" stroke="${purple}" stroke-width="2.5"/>${point(exit, 4, `fill="${green}"`)}`;
  else {
    const halo =
      focus === "load" && view.load !== undefined
        ? ring(view.load)
        : point(exit, 14, `fill="${green}" fill-opacity=".16"`);
    end = halo + point(exit, 7, `fill="${green}"`);
    if (arriving) {
      // Light the exit as the line reaches it. The second hop starts later, so it lands later.
      const delay = Math.round(motion.arriveMs * (hop ? 0.9 : 0.75));
      animate("pop", "from{opacity:0;transform:scale(.9)}", `240ms ${strongOut} ${delay}ms backwards`);
      animate("land", pingFrames(0, 99), `480ms ${strongOut} ${delay}ms backwards`);
      // Keep the pending exit in place until then.
      animate("hold", "from{opacity:1}", `160ms ease ${delay}ms backwards`);
      end = `${point(exit, 6, `class="hold" opacity="0" stroke="${purple}" stroke-width="2" stroke-dasharray="3 3.28"`)}<g class="pop">${end}</g>${ping(exit, "land", green)}`;
    }
  }
  if (!off) points += `<g opacity="${dim(exitFocus)}">${end}</g>`;

  let words = `<g text-anchor="start"><text x="24" y="147" font-size="13" font-weight="600" fill="${dim("client") === 1 ? fg : muted}">This Mac</text>${d0 ? `<text x="24" y="163" font-size="12" fill="${muted}">${escape(d0)}</text>` : ""}</g>`;
  if (t1 !== undefined)
    words += `<g text-anchor="middle"><text x="215" y="127" font-size="13" font-weight="600" fill="${dim("secureCore") === 1 ? fg : muted}">${escape(t1)}</text>${d1 ? `<text x="215" y="143" font-size="12" fill="${muted}">${escape(d1)}</text>` : ""}</g>`;
  if (!off)
    words += `<g text-anchor="end"><text x="406" y="147" font-size="13" font-weight="600" fill="${dim(exitFocus) === 1 ? fg : muted}">${escape(t2)}</text>${d2 ? `<text x="406" y="163" font-size="12" fill="${muted}">${escape(d2)}</text>` : ""}</g>`;

  // Reduced motion keeps a slow fade while connecting, since it reports a real state.
  const gentle = connecting
    ? "@keyframes wait{50%{opacity:.35}}.wait{animation:wait 2400ms ease-in-out infinite!important}"
    : "";
  const style = css
    ? `<style>.wave,.pop,.land{transform-box:fill-box;transform-origin:center}${css}@media (prefers-reduced-motion:reduce){*{animation:none!important}${gentle}}</style>`
    : "";
  const glint = loading
    ? `<linearGradient id="glint" gradientUnits="userSpaceOnUse" x1="6" x2="424" y1="0" y2="0"><stop stop-color="${purple}" stop-opacity="0"/><stop offset=".2" stop-color="${purple}"/><stop offset=".8" stop-color="${purple}"/><stop offset="1" stop-color="${purple}" stop-opacity="0"/></linearGradient>`
    : "";
  const holes = off ? (hasMid ? geo.holesOffMid : geo.holesOff) : hasMid ? geo.holesAll : geo.holesDirect;
  const run = style && view.motionId ? ` data-run="${Number(view.motionId)}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg"${run} width="${WIDTH}" height="${HEIGHT}" viewBox="0 ${ORIGIN} ${WIDTH} ${HEIGHT}" fill="none" stroke-linecap="round" stroke-linejoin="round" font-family="-apple-system,system-ui,sans-serif">${style}<defs><linearGradient id="line" gradientUnits="userSpaceOnUse" x1="34" x2="396" y1="0" y2="0"><stop stop-color="${purple}" stop-opacity=".35"/><stop offset=".45" stop-color="${purple}"/></linearGradient><linearGradient id="ground" gradientUnits="userSpaceOnUse" x1="6" x2="424" y1="0" y2="0">${stops}</linearGradient>${glint}<mask id="holes" maskUnits="userSpaceOnUse" x="0" y="${ORIGIN}" width="${WIDTH}" height="${HEIGHT}"><rect y="${ORIGIN}" width="${WIDTH}" height="${HEIGHT}" fill="#fff"/><g fill="#000">${holes}</g></mask></defs><g mask="url(#holes)"><path d="${limb}" stroke="url(#ground)" stroke-width="1.5"/><g fill="${ground}">${globe}</g>${life}</g>${line}${points}<g style="font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased">${words}</g></svg>`;
}

let base64Scratch: Buffer | undefined;
const altEscapeRe = /[[\]\\\r\n]/;

export function routeMarkdown(view: RouteView, motion: RouteMotion) {
  const place = view.city ? (view.country ? `${view.city}, ${view.country}` : view.city) : (view.country ?? "");
  const entry = view.entry || (view.state === "Connected" && view.secureCore ? "an unknown Secure Core entry" : "");
  const rawAlt =
    view.state === "Connected" || view.state === "Preview" || (view.state === "Connecting" && place)
      ? `${view.state === "Preview" ? "Possible route" : view.state === "Connecting" ? "Requested route" : "Route"}${entry ? ` through ${entry}` : ""} to ${place || "unknown exit"}`
      : view.state;
  const alt = altEscapeRe.test(rawAlt) ? rawAlt.replace(/[[\]\\\r\n]/g, " ") : rawAlt;
  const svg = routeSVG(view, motion);
  base64Scratch ??= Buffer.alloc(65536);
  const encoded =
    svg.length * 3 <= base64Scratch.length
      ? base64Scratch.toString("base64", 0, base64Scratch.write(svg, 0, "utf8"))
      : Buffer.from(svg).toString("base64");
  return `![${alt}](data:image/svg+xml;base64,${encoded})`;
}
