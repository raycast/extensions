// Generates the "Hot Seat" art: Bean the mascot in every state, the Store icon and the README banner.
//
//   node scripts/generate-icons.mjs            (from the project folder, or anywhere)
//   node scripts/generate-icons.mjs --preview  (also writes a contact sheet to $TMPDIR/hot-seat-preview.png)
//
// Needs macOS: `sips` turns the SVGs into PNGs. No npm dependencies.
// Writes:
//   assets/bean-<state>.png       128px widget glyphs, one set for light and dark (outlined, full colour)
//   assets/icon.png               512px Store icon (a tile with its own background: works on light and dark)
//   media/hot-seat-banner.png     1600x800 README banner
import { writeFileSync, mkdirSync, mkdtempSync, rmSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "hot-seat-"));

function toPng(svg, out) {
  const s = join(tmp, "art.svg");
  writeFileSync(s, svg);
  mkdirSync(dirname(out), { recursive: true });
  execFileSync("sips", ["-s", "format", "png", s, "--out", out], { stdio: "ignore" });
}

const svg = (w, h, body, vb = `0 0 ${w} ${h}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}">${body}</svg>`;

// ---- Palette ----------------------------------------------------------------------------------------
// Bean's body is a mood ring: it takes the state colour (keep in sync with INK in src/widgets/sit-stand.tsx).
// Everything shares one dark outline so the art holds up on light and dark cards alike.

const OUT = "#2A1A14"; // outline, pupils, mouths
const W = 5; // outline weight on the 128 grid
const MOOD = {
  cool: { base: "#5B9BFF", shade: "#3A6FDB", light: "#A9CBFF" },
  warm: { base: "#FFB13B", shade: "#E08600", light: "#FFD99A" },
  hot: { base: "#FF6A4D", shade: "#D93A3A", light: "#FFB3A1" },
  fire: { base: "#F2433A", shade: "#B8222A", light: "#FF9C8F" },
  mint: { base: "#3DD68C", shade: "#12A26B", light: "#A8F0CB" },
  gold: { base: "#FFD43B", shade: "#E0A800", light: "#FFF0A8" },
  grey: { base: "#B4B4BA", shade: "#8E8E93", light: "#E2E2E6" },
};
const WOOD = { base: "#9A6445", shade: "#6E4530", light: "#C08A64" };

// Line-weight multiplier: 1 for scene art, heavier for the tiny ring icons.
let K = 1;
const o = (w = W) => `stroke="${OUT}" stroke-width="${w * K}" stroke-linejoin="round" stroke-linecap="round"`;
const strokeOnly = (c, w) =>
  `fill="none" stroke="${c}" stroke-width="${w * K}" stroke-linecap="round" stroke-linejoin="round"`;
let uid = 0;

// ---- Props ------------------------------------------------------------------------------------------

/** Front-view chair: backrest behind the sitter, seat slab, two legs. `face` makes it a snoozing sidekick. */
function chair({ x = 0, y = 0, s = 1, face = false, opacity = 1 } = {}) {
  return `<g transform="translate(${x} ${y}) scale(${s})" opacity="${opacity}">
    <rect x="30" y="94" width="11" height="28" rx="4" fill="${WOOD.shade}" ${o()}/>
    <rect x="87" y="94" width="11" height="28" rx="4" fill="${WOOD.shade}" ${o()}/>
    <rect x="28" y="20" width="72" height="66" rx="16" fill="${WOOD.base}" ${o()}/>
    <rect x="36" y="27" width="56" height="10" rx="5" fill="${WOOD.light}" opacity="0.7"/>
    <rect x="18" y="80" width="92" height="17" rx="8" fill="${WOOD.light}" ${o()}/>
    <rect x="22" y="90" width="84" height="5" rx="2.5" fill="${WOOD.shade}" opacity="0.55"/>
    ${
      face
        ? `<path d="M44 54 q7 6 14 0 M70 54 q7 6 14 0" ${strokeOnly(OUT, 4.5)}/>
           <path d="M58 68 q6 4 12 0" ${strokeOnly(OUT, 4)}/>
           <ellipse cx="40" cy="64" rx="5" ry="3" fill="#FF8FA0" opacity="0.7"/><ellipse cx="88" cy="64" rx="5" ry="3" fill="#FF8FA0" opacity="0.7"/>`
        : ""
    }
  </g>`;
}

/** A flame tongue standing on (x, y), `h` tall. */
const flame = (x, y, h, lean = 0) => {
  const w = h * 0.42;
  return `<path d="M${x - w} ${y} C${x - w} ${y - h * 0.45}, ${x + lean - w * 0.2} ${y - h * 0.6}, ${x + lean} ${y - h}
    C${x + lean + w * 0.5} ${y - h * 0.62}, ${x + w} ${y - h * 0.45}, ${x + w} ${y} Z" fill="#FF7A1A" ${o(4)}/>
    <path d="M${x - w * 0.45} ${y - 2} C${x - w * 0.45} ${y - h * 0.3}, ${x + lean * 0.5} ${y - h * 0.4}, ${x + lean * 0.5} ${y - h * 0.62}
    C${x + w * 0.45} ${y - h * 0.38}, ${x + w * 0.45} ${y - h * 0.25}, ${x + w * 0.45} ${y - 2} Z" fill="#FFD43B"/>`;
};
const flames = (n) =>
  ({
    1: flame(22, 84, 18, -3) + flame(106, 84, 18, 3),
    2: flame(20, 86, 30, -4) + flame(108, 86, 30, 4) + flame(34, 84, 18, -2) + flame(94, 84, 18, 2),
    3: flame(18, 88, 40, -5) + flame(110, 88, 40, 5) + flame(32, 86, 28, -3) + flame(96, 86, 28, 3),
  })[n] ?? "";

/** A puff of steam. */
const puff = (x, y, r = 7) =>
  `<g><circle cx="${x}" cy="${y}" r="${r}" fill="#FFFFFF" ${o(4)}/><circle cx="${x + r * 0.9}" cy="${y - r * 0.6}" r="${r * 0.8}" fill="#FFFFFF" ${o(4)}/><circle cx="${x + r * 0.2}" cy="${y - r * 0.2}" r="${r * 0.85}" fill="#FFFFFF"/></g>`;
const sweat = (x, y, s = 1) =>
  `<path d="M${x} ${y} c ${-6 * s} ${9 * s}, ${-7 * s} ${16 * s}, 0 ${16 * s} c ${7 * s} 0, ${6 * s} ${-7 * s}, 0 ${-16 * s} Z" fill="#8FD3FF" ${o(3.5)}/>
   <ellipse cx="${x - 1.5 * s}" cy="${y + 10 * s}" rx="${1.6 * s}" ry="${2.6 * s}" fill="#FFFFFF"/>`;
const sparkle = (x, y, r, c = "#FFFFFF") =>
  `<path d="M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z" fill="${c}" ${o(3)}/>`;

// ---- Bean -------------------------------------------------------------------------------------------
// A chunky gumdrop with a curly sprout, big eyes and stubby limbs. Drawn around (cx, top) with width w, height h.

function beanBody(cx, top, w, h, mood) {
  const m = MOOD[mood];
  const l = cx - w / 2;
  const r = cx + w / 2;
  const b = top + h;
  const d = `M${l} ${b - h * 0.28} C${l} ${top + h * 0.25}, ${cx - w * 0.3} ${top}, ${cx} ${top} C${cx + w * 0.3} ${top}, ${r} ${top + h * 0.25}, ${r} ${b - h * 0.28} C${r} ${b - 2}, ${cx + w * 0.3} ${b}, ${cx} ${b} C${cx - w * 0.3} ${b}, ${l} ${b - 2}, ${l} ${b - h * 0.28} Z`;
  const id = `b${uid++}`;
  return `
    <clipPath id="${id}"><path d="${d}"/></clipPath>
    <path d="${d}" fill="${m.base}"/>
    <g clip-path="url(#${id})">
      <ellipse cx="${cx + w * 0.42}" cy="${b + h * 0.02}" rx="${w * 0.75}" ry="${h * 0.42}" fill="${m.shade}"/>
      <ellipse cx="${cx - w * 0.24}" cy="${top + h * 0.2}" rx="${w * 0.14}" ry="${h * 0.08}" fill="${m.light}" transform="rotate(-30 ${cx - w * 0.24} ${top + h * 0.2})"/>
    </g>
    <path d="${d}" fill="none" ${o()}/>
    <path d="M${cx} ${top + 1} c -2 -9, 6 -14, 11 -9 c 4 4, -1 9, -5 6" ${strokeOnly(OUT, W + 4)}/>
    <path d="M${cx} ${top + 1} c -2 -9, 6 -14, 11 -9 c 4 4, -1 9, -5 6" ${strokeOnly(m.base, W - 1)}/>`;
}

/** Eyes centred on (cx, y), `gap` apart. */
function eyes(cx, y, kind, gap = 22) {
  const L = cx - gap / 2;
  const R = cx + gap / 2;
  const ball = (x, rx = 8.5, ry = 10) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#FFFFFF" ${o(4)}/>`;
  const pupil = (x, dx = 0, dy = 0, r = 4.8) =>
    `<circle cx="${x + dx}" cy="${y + dy}" r="${r}" fill="${OUT}"/><circle cx="${x + dx - r * 0.35}" cy="${y + dy - r * 0.4}" r="${r * 0.36}" fill="#FFFFFF"/>`;
  switch (kind) {
    case "content": // relaxed, half-closed smiling eyes
      return `<path d="M${L - 7} ${y + 1} q7 -7 14 0 M${R - 7} ${y + 1} q7 -7 14 0" ${strokeOnly(OUT, 5)}/>`;
    case "side": // side-eye under heavy lids
      return (
        ball(L) + ball(R) + pupil(L, 3.5, 2) + pupil(R, 3.5, 2) +
        `<path d="M${L - 9} ${y - 2} h18 M${R - 9} ${y - 2} h18" ${strokeOnly(OUT, 4.5)}/>` +
        `<path d="M${L - 8.5} ${y - 2} a8.5 10 0 0 1 17 0 Z M${R - 8.5} ${y - 2} a8.5 10 0 0 1 17 0 Z" fill="${OUT}" opacity="0.18"/>`
      );
    case "worried": // wide, brows up
      return ball(L, 9, 11) + ball(R, 9, 11) + pupil(L, 0, 1, 4) + pupil(R, 0, 1, 4) +
        `<path d="M${L - 8} ${y - 15} l12 -4 M${R + 8} ${y - 15} l-12 -4" ${strokeOnly(OUT, 4)}/>`;
    case "panic": // huge, tiny pupils
      return ball(L, 10, 12) + ball(R, 10, 12) + pupil(L, 0, 0, 3) + pupil(R, 0, 0, 3) +
        `<path d="M${L - 9} ${y - 18} l12 3 M${R + 9} ${y - 18} l-12 3" ${strokeOnly(OUT, 4)}/>`;
    case "squeeze": // > <
      return `<path d="M${L - 7} ${y - 7} l12 7 l-12 7 M${R + 7} ${y - 7} l-12 7 l12 7" ${strokeOnly(OUT, 5)}/>`;
    case "proud": // bright open eyes with sparkle, confident brows
      return ball(L) + ball(R) + pupil(L, 0, -1, 5.2) + pupil(R, 0, -1, 5.2) +
        `<path d="M${L - 8} ${y - 15} l12 3 M${R + 8} ${y - 15} l-12 3" ${strokeOnly(OUT, 4)}/>`;
    case "joy": // ^ ^
      return `<path d="M${L - 7} ${y + 3} l7 -8 l7 8 M${R - 7} ${y + 3} l7 -8 l7 8" ${strokeOnly(OUT, 5)}/>`;
    case "sleep":
      return `<path d="M${L - 7} ${y} q7 6 14 0 M${R - 7} ${y} q7 6 14 0" ${strokeOnly(OUT, 4.5)}/>`;
    default:
      return "";
  }
}

function mouth(cx, y, kind) {
  switch (kind) {
    case "smile":
      return `<path d="M${cx - 7} ${y} q7 6 14 0" ${strokeOnly(OUT, 4.5)}/>`;
    case "flat":
      return `<path d="M${cx - 6} ${y + 1} q4 -2 8 0 t5 0" ${strokeOnly(OUT, 4.5)}/>`;
    case "o":
      return `<ellipse cx="${cx}" cy="${y + 2}" rx="5" ry="6" fill="${OUT}"/>`;
    case "wobble":
      return `<path d="M${cx - 10} ${y + 2} l4 -3 l4 3 l4 -3 l4 3 l4 -3" ${strokeOnly(OUT, 4)}/>`;
    case "scream":
      return `<path d="M${cx - 10} ${y - 3} q10 -4 20 0 q0 16 -10 16 q-10 0 -10 -16 Z" fill="${OUT}"/><ellipse cx="${cx}" cy="${y + 9}" rx="5" ry="3" fill="#FF7A8A"/>`;
    case "grin":
      return `<path d="M${cx - 11} ${y - 2} q11 2 22 0 q-2 13 -11 13 q-9 0 -11 -13 Z" fill="${OUT}"/><path d="M${cx - 7} ${y + 6} q7 -3 14 0 q-3 4 -7 4 q-4 0 -7 -4 Z" fill="#FF7A8A"/>`;
    default:
      return "";
  }
}

const blush = (cx, y, gap = 36) =>
  `<ellipse cx="${cx - gap / 2}" cy="${y}" rx="5" ry="3" fill="#FF6F91" opacity="0.55"/><ellipse cx="${cx + gap / 2}" cy="${y}" rx="5" ry="3" fill="#FF6F91" opacity="0.55"/>`;

const limb = (d, mood) => `<path d="${d}" ${strokeOnly(OUT, 13)}/><path d="${d}" ${strokeOnly(MOOD[mood].base, 6)}/>`;

/** Bean sitting on the chair seat, front view. */
function sitter({ mood, eye, mo, arms = "rest", blushes = false }) {
  const cx = 64;
  const armD = {
    rest: ["M30 74 q-7 4 -5 12", "M98 74 q7 4 5 12"],
    flail: ["M30 64 q-14 -6 -16 -20", "M98 64 q14 -6 16 -20"],
  }[arms];
  return (
    limb("M50 92 v14", mood) + limb("M78 92 v14", mood) +
    limb(armD[0], mood) + limb(armD[1], mood) +
    beanBody(cx, 24, 74, 72, mood) +
    (blushes ? blush(cx, 72, 44) : "") +
    eyes(cx, 56, eye, 26) + mouth(cx, 74, mo)
  );
}

/** Bean mid-leap, arms flung up, legs tucked. */
const leapingBean = (cx, top) =>
  limb(`M${cx - 12} ${top + 62} q-8 10 -2 18`, "mint") + limb(`M${cx + 12} ${top + 62} q8 10 2 18`, "mint") +
  limb(`M${cx - 26} ${top + 26} q-14 -8 -16 -26`, "mint") + limb(`M${cx + 26} ${top + 26} q14 -8 16 -26`, "mint") +
  beanBody(cx, top, 60, 66, "mint") + eyes(cx, top + 30, "joy", 22) + mouth(cx, top + 46, "grin");

// ---- States -----------------------------------------------------------------------------------------

const glyphs = {
  // Sitting, seat still cool: blue, relaxed, content.
  "sit-cool": () => chair() + sitter({ mood: "cool", eye: "content", mo: "smile", blushes: true }),
  // Warming: amber, side-eye, one sweat drop.
  "sit-warm": () => chair() + sitter({ mood: "warm", eye: "side", mo: "flat" }) + sweat(106, 20, 1.1),
  // Overdue, four stages that escalate.
  "hot-0": () => chair() + sitter({ mood: "hot", eye: "worried", mo: "o" }) + sweat(106, 18, 1.1) + sweat(20, 34, 0.8),
  "hot-1": () => flames(1) + chair() + sitter({ mood: "hot", eye: "panic", mo: "wobble" }) + sweat(106, 16, 1.1),
  "hot-2": () => flames(2) + chair() + sitter({ mood: "fire", eye: "panic", mo: "scream", arms: "flail" }) + puff(22, 26) + puff(96, 22),
  "hot-3": () =>
    flames(3) + chair() + sitter({ mood: "fire", eye: "squeeze", mo: "scream", arms: "flail" }) +
    puff(18, 22, 8) + puff(98, 16, 8) + flame(64, 26, 16),
  // Escaped the hot seat: mint, mid-leap, motion lines, chair still smoking below.
  leap: () =>
    `<rect x="26" y="108" width="76" height="14" rx="7" fill="${WOOD.light}" ${o()}/>` +
    flame(34, 110, 16, -2) + flame(94, 110, 16, 2) + leapingBean(64, 16) +
    `<path d="M40 94 l-8 8 M64 98 v12 M88 94 l8 8" ${strokeOnly(OUT, 5)}/>`,
  // Standing: mint, tall and proud, hands on hips, chair parked behind.
  stand: () =>
    limb("M54 92 l-4 22", "mint") + limb("M74 92 l4 22", "mint") +
    `<ellipse cx="48" cy="118" rx="9" ry="5" fill="${OUT}"/><ellipse cx="80" cy="118" rx="9" ry="5" fill="${OUT}"/>` +
    limb("M36 60 q-12 8 -2 20", "mint") + limb("M92 60 q12 8 2 20", "mint") +
    beanBody(64, 12, 60, 86, "mint") + eyes(64, 42, "proud", 22) + mouth(64, 62, "grin") + sparkle(108, 18, 9, "#FFFFFF"),
  // Goal: gold champion, arms up, crown, confetti.
  goal: () =>
    `<g>${[
      [14, 30, "#5B9BFF", 20], [108, 22, "#FF6A4D", -25], [22, 70, "#3DD68C", 35], [110, 64, "#B07CFF", -10],
      [30, 12, "#FF6F91", 10], [96, 6, "#3DD68C", 40],
    ].map(([x, y, c, r]) => `<rect x="${x}" y="${y}" width="9" height="5" rx="1.5" fill="${c}" ${o(2.5)} transform="rotate(${r} ${x} ${y})"/>`).join("")}</g>` +
    limb("M54 104 l-4 14", "gold") + limb("M74 104 l4 14", "gold") +
    limb("M40 66 q-12 -10 -12 -26", "gold") + limb("M88 66 q12 -10 12 -26", "gold") +
    beanBody(64, 40, 56, 66, "gold") + eyes(64, 68, "joy", 22) + mouth(64, 84, "grin") + blush(64, 80, 40) +
    `<path d="M46 34 l-2 -18 l10 9 l10 -14 l10 14 l10 -9 l-2 18 Z" fill="#FFE680" ${o(4)}/>` +
    `<circle cx="64" cy="27" r="3.2" fill="#FF4D6D" ${o(2)}/>`,
  // Goal ring, not yet reached: a mint pennant on a wooden pole.
  flag: () =>
    `<rect x="34" y="10" width="10" height="110" rx="5" fill="${WOOD.base}" ${o()}/>` +
    `<path d="M44 16 C64 8, 80 26, 106 18 L98 42 L106 64 C80 72, 64 54, 44 62 Z" fill="${MOOD.mint.base}" ${o()}/>` +
    `<path d="M48 50 C64 44, 80 60, 100 56 L106 64 C80 72, 64 54, 44 62 Z" fill="${MOOD.mint.shade}"/>` +
    `<path d="M44 16 C64 8, 80 26, 106 18 L98 42 L106 64 C80 72, 64 54, 44 62 Z" fill="none" ${o()}/>` +
    `<circle cx="39" cy="10" r="7" fill="${MOOD.gold.base}" ${o(4)}/>`,
  // Away: Bean's gone, the chair snoozes.
  away: () =>
    chair({ face: true }) +
    [["M86 4 h16 l-16 16 h16", 9, 4], ["M106 -4 h10 l-10 10 h10", 8, 3.5]]
      .map(([d, w, i]) => `<path d="${d}" ${strokeOnly(OUT, w)}/><path d="${d}" ${strokeOnly("#E2E2E6", i)}/>`)
      .join(""),
};

// ---- Ring icons -------------------------------------------------------------------------------------
// The widget ring shows its icon at ~22-24px, so these are tight close-ups, not the scenes above: Bean's
// face fills the frame, eyes and mouth are oversized, lines are heavier, and each state keeps only one or
// two bold cues. Everything that matters sits inside a centred circle of ~90% of the canvas.

/** Scales a drawing about (x, y). */
const zoom = (x, y, k, body) => `<g transform="translate(${x} ${y}) scale(${k}) translate(${-x} ${-y})">${body}</g>`;

/** Bean as a close-up bust. */
function bust({ mood, eye, mo, w = 100, top = 24, eyeY = 64, noTuft = false, blushes = true }) {
  let body = beanBody(64, top, w, 128 - top + 30, mood);
  if (noTuft) body = body.replace(/<path d="M64 \d+[^>]*\/>/g, "");
  return (
    body +
    (blushes ? blush(64, eyeY + 22, 64) : "") +
    zoom(64, eyeY, 1.5, eyes(64, eyeY, eye, 26)) +
    zoom(64, eyeY + 26, 1.5, mouth(64, eyeY + 26, mo))
  );
}

/** Wooden chair-back peeking out either side of Bean. */
const chairBack = `<rect x="6" y="34" width="116" height="110" rx="22" fill="${WOOD.base}" ${o()}/>
  <rect x="16" y="42" width="96" height="9" rx="4.5" fill="${WOOD.light}" opacity="0.7"/>`;

/** Flames licking up from the bottom edge, in front of Bean. */
const fireLine = (h) => flame(26, 122, h, -3) + flame(102, 122, h, 3) + (h > 36 ? flame(64, 126, h * 0.55) : "");

const ringGlyphs = {
  "sit-cool": () => chairBack + bust({ mood: "cool", eye: "content", mo: "smile", w: 92 }),
  "sit-warm": () => chairBack + bust({ mood: "warm", eye: "side", mo: "flat", w: 92 }) + sweat(108, 14, 1.7),
  "hot-0": () => bust({ mood: "hot", eye: "worried", mo: "o", blushes: false }) + sweat(108, 12, 1.7) + fireLine(22),
  "hot-1": () => bust({ mood: "hot", eye: "panic", mo: "wobble", blushes: false }) + sweat(110, 10, 1.5) + fireLine(32),
  "hot-2": () =>
    bust({ mood: "fire", eye: "panic", mo: "scream", blushes: false }) + puff(18, 30, 10) + puff(100, 22, 10) + fireLine(42),
  "hot-3": () =>
    bust({ mood: "fire", eye: "squeeze", mo: "scream", blushes: false, noTuft: true }) +
    flame(64, 30, 28) + puff(14, 34, 11) + puff(102, 26, 11) + fireLine(52),
  leap: () =>
    limb("M30 70 q-14 -14 -12 -40", "mint") + limb("M98 70 q14 -14 12 -40", "mint") +
    bust({ mood: "mint", eye: "joy", mo: "grin", w: 84, top: 28, eyeY: 66 }) +
    `<path d="M12 84 v26 M116 84 v26 M24 100 v18 M104 100 v18" ${strokeOnly(OUT, 6)}/>`,
  stand: () => bust({ mood: "mint", eye: "proud", mo: "grin" }) + sparkle(108, 22, 13),
  goal: () =>
    `<rect x="8" y="44" width="12" height="7" rx="2" fill="#5B9BFF" ${o(3)} transform="rotate(25 8 44)"/>
     <rect x="108" y="50" width="12" height="7" rx="2" fill="#FF6F91" ${o(3)} transform="rotate(-25 108 50)"/>` +
    bust({ mood: "gold", eye: "joy", mo: "grin", top: 34, eyeY: 72, noTuft: true }) +
    `<path d="M40 38 l-3 -28 l14 12 l13 -18 l13 18 l14 -12 l-3 28 Z" fill="#FFE680" ${o(5)}/>
     <circle cx="64" cy="27" r="4.5" fill="#FF4D6D" ${o(2.5)}/>`,
  flag: () =>
    `<rect x="22" y="8" width="13" height="116" rx="6.5" fill="${WOOD.base}" ${o()}/>` +
    `<path d="M35 16 C60 4, 82 28, 116 16 L104 48 L116 80 C82 92, 60 68, 35 80 Z" fill="${MOOD.mint.base}" ${o()}/>` +
    `<path d="M40 64 C60 56, 82 76, 108 72 L116 80 C82 92, 60 68, 35 80 Z" fill="${MOOD.mint.shade}"/>` +
    `<path d="M35 16 C60 4, 82 28, 116 16 L104 48 L116 80 C82 92, 60 68, 35 80 Z" fill="none" ${o()}/>` +
    `<circle cx="28.5" cy="9" r="8" fill="${MOOD.gold.base}" ${o(4)}/>`,
  // Away: the chair's sleepy face fills the frame.
  away: () =>
    `<rect x="12" y="20" width="104" height="96" rx="26" fill="${WOOD.base}" ${o()}/>
     <rect x="24" y="28" width="80" height="11" rx="5.5" fill="${WOOD.light}" opacity="0.7"/>
     <path d="M30 70 q11 10 22 0 M76 70 q11 10 22 0" ${strokeOnly(OUT, 6)}/>
     <path d="M56 92 q8 6 16 0" ${strokeOnly(OUT, 5)}/>
     <ellipse cx="28" cy="86" rx="8" ry="5" fill="#FF8FA0" opacity="0.75"/><ellipse cx="100" cy="86" rx="8" ry="5" fill="#FF8FA0" opacity="0.75"/>` +
    [["M84 6 h22 l-22 22 h22", 7, 3.5]]
      .map(([d, w, i]) => `<path d="${d}" ${strokeOnly(OUT, w)}/><path d="${d}" ${strokeOnly("#E2E2E6", i)}/>`)
      .join(""),
};

K = 1.5;
for (const [name, draw] of Object.entries(ringGlyphs)) {
  toPng(svg(128, 128, draw()), join(root, "assets", `bean-${name}.png`));
}
K = 1;

// ---- Store icon: Bean with its head on fire, on a deep ember tile ------------------------------------
// One silhouette: mint Bean whose sprout has become a flame. Laid out on the macOS icon grid (tile ~80% of
// the canvas, soft drop shadow), with a top sheen and a bottom shade for depth. The tile carries its own
// background, so it reads on light and dark.

const TILE = { x: 50, y: 50, s: 412, r: 92 };
const tileRect = (extra) => `<rect x="${TILE.x}" y="${TILE.y}" width="${TILE.s}" height="${TILE.s}" rx="${TILE.r}" ${extra}/>`;

/** A big flame with a curl at the tip, standing on (cx, base). */
const bigFlame = (cx, base, h, w, fill, outline = true) =>
  `<path d="M${cx - w / 2} ${base - h * 0.25} C${cx - w / 2} ${base - h * 0.6}, ${cx - w * 0.15} ${base - h * 0.7}, ${cx - w * 0.05} ${base - h}
   C${cx + w * 0.12} ${base - h * 0.8}, ${cx + w * 0.22} ${base - h * 0.72}, ${cx + w * 0.3} ${base - h * 0.82}
   C${cx + w * 0.52} ${base - h * 0.6}, ${cx + w / 2} ${base - h * 0.45}, ${cx + w / 2} ${base - h * 0.25}
   C${cx + w / 2} ${base - h * 0.02}, ${cx + w * 0.25} ${base}, ${cx} ${base} C${cx - w * 0.25} ${base}, ${cx - w / 2} ${base - h * 0.02}, ${cx - w / 2} ${base - h * 0.25} Z"
   fill="${fill}" ${outline ? o(14) : ""}/>`;

const logo = `
  <defs>
    <linearGradient id="logo-tile" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3A1B4A"/><stop offset="1" stop-color="#1A0B24"/>
    </linearGradient>
    <radialGradient id="logo-ember" cx="0.5" cy="0.55" r="0.5">
      <stop offset="0" stop-color="#FF6B2C" stop-opacity="0.75"/><stop offset="1" stop-color="#FF6B2C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="logo-fire" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#E8243C"/><stop offset="0.5" stop-color="#FF7A1A"/><stop offset="1" stop-color="#FFD43B"/>
    </linearGradient>
    <linearGradient id="logo-sheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.3"/><stop offset="0.4" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="logo-floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.6" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.25"/>
    </linearGradient>
    <filter id="logo-shadow" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="10"/></filter>
    <clipPath id="logo-clip">${tileRect("")}</clipPath>
  </defs>
  <rect x="${TILE.x}" y="${TILE.y + 12}" width="${TILE.s}" height="${TILE.s}" rx="${TILE.r}" fill="#000000" opacity="0.28" filter="url(#logo-shadow)"/>
  ${tileRect(`fill="url(#logo-tile)"`)}
  <g clip-path="url(#logo-clip)">
    <circle cx="256" cy="300" r="240" fill="url(#logo-ember)"/>
    <g transform="translate(262 150) rotate(6)">
      ${bigFlame(0, 70, 160, 120, "url(#logo-fire)")}
      ${bigFlame(2, 64, 104, 70, "#FFD43B", false)}
      ${bigFlame(4, 60, 56, 36, "#FFF6D0", false)}
    </g>
    <g transform="translate(78 150) scale(2.78)">
      ${beanBody(64, 20, 100, 110, "mint").replace(/<path d="M64 21[^>]*\/>/g, "")}
      ${eyes(64, 62, "proud", 32)}${mouth(64, 86, "grin")}${blush(64, 82, 60)}
    </g>
  </g>
  ${tileRect(`fill="url(#logo-sheen)"`)}
  ${tileRect(`fill="url(#logo-floor)"`)}
  <rect x="${TILE.x + 1.5}" y="${TILE.y + 1.5}" width="${TILE.s - 3}" height="${TILE.s - 3}" rx="${TILE.r - 1.5}" fill="none" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="3"/>`;
toPng(svg(512, 512, logo), join(root, "assets", "icon.png"));

// ---- README banner ----------------------------------------------------------------------------------

const cast = [
  ["sit-cool", "#3B82F6", "Seat's cool", 0.35],
  ["sit-warm", "#F08C00", "Getting toasty", 0.8],
  ["hot-2", "#E5484D", "Chair's melting", 1],
  ["leap", "#11A36A", "Saved from the fire", 0.5],
  ["goal", "#D9A400", "Goal crushed", 1],
  ["away", "#8E8E93", "Seat's empty", 0],
];
const font = `font-family="Helvetica Neue, Helvetica, Arial, sans-serif"`;
const bold = `font-family="HelveticaNeue-Bold, Helvetica Neue, Helvetica, Arial, sans-serif"`;
let banner = `
  <rect width="1600" height="800" fill="#FFF8F0"/>
  <g transform="translate(70 56) scale(0.44)">${logo}</g>
  <text x="300" y="168" ${bold} font-size="72" fill="#1D1D1F">Standing Desk Buddy</text>
  <text x="302" y="222" ${font} font-size="34" fill="#6E6E73">Meet Bean. Sit too long and the seat heats up. Stand up to cool it off.</text>`;
cast.forEach(([name, color, caption, frac], i) => {
  const cx = 160 + i * 256;
  const cy = 500;
  const r = 100;
  const len = 2 * Math.PI * r;
  banner += `
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="#FFFFFF" stroke="#EDE5DC" stroke-width="18"/>
  ${frac ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="18" stroke-linecap="round" stroke-dasharray="${len * frac} ${len}" transform="rotate(-90 ${cx} ${cy})"/>` : ""}
  <svg x="${cx - 70}" y="${cy - 72}" width="140" height="140" viewBox="0 -6 128 134">${glyphs[name]()}</svg>
  <text x="${cx}" y="${cy + 162}" ${bold} font-size="28" fill="${color}" text-anchor="middle">${caption.replace("'", "&#8217;")}</text>`;
});
toPng(svg(1600, 800, banner), join(root, "media", "hot-seat-banner.png"));

// ---- Optional contact sheet: every glyph at 120px and 24px in a ring, light and dark, plus the icon --

if (process.argv.includes("--preview")) {
  const names = Object.keys(glyphs);
  const b64 = (f) => readFileSync(join(root, f)).toString("base64");
  let body = "";
  ["#FFFFFF", "#1E1E1E"].forEach((bg, row) => {
    const y = row * 240;
    body += `<rect y="${y}" width="${names.length * 130 + 420}" height="240" fill="${bg}"/>`;
    names.forEach((n, i) => {
      const img = `href="data:image/png;base64,${b64(`assets/bean-${n}.png`)}"`;
      body += `<image x="${i * 130 + 5}" y="${y + 8}" width="120" height="120" ${img}/>
        <circle cx="${i * 130 + 65}" cy="${y + 190}" r="22" fill="none" stroke="#888" stroke-width="3"/>
        <image x="${i * 130 + 53}" y="${y + 178}" width="24" height="24" ${img}/>`;
    });
    [192, 64, 32, 16].reduce((x, z) => {
      body += `<image x="${x}" y="${y + 10}" width="${z}" height="${z}" href="data:image/png;base64,${b64("assets/icon.png")}"/>`;
      return x + z + 8;
    }, names.length * 130 + 10);
  });
  const out = join(tmpdir(), "hot-seat-preview.png");
  toPng(svg(names.length * 130 + 420, 480, body), out);
  console.log(`Preview: ${out}`);
}

rmSync(tmp, { recursive: true, force: true });
console.log("Generated glyphs, icon and banner.");
