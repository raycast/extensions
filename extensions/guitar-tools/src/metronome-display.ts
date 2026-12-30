import {
  MAX_BPM,
  MIN_BPM,
  meterLabel,
  soundOf,
  SUBDIVISIONS,
  tempoName,
  type MetronomeConfig,
} from "./metronome-model";

export interface MetronomeView {
  config: MetronomeConfig;
  running: boolean;
  /** Current beat in the bar (0 = first beat), null when stopped. */
  beat: number | null;
  /** Absolute beat counter: swings the pendulum. */
  abs: number;
  taps: number;
  dark: boolean;
}

export const SVG_WIDTH = 700;
export const SVG_HEIGHT = 360;

function palette(dark: boolean) {
  return dark
    ? {
        fg: "#f5f5f7",
        muted: "#a1a3ab",
        track: "#2c2e36",
        face: "#22242b",
        line: "#44464f",
        accent: "#ff9f43",
        beat: "#4fd1c5",
        live: "#58e49c",
        ink: "#17191d",
      }
    : {
        fg: "#17191d",
        muted: "#60636c",
        track: "#e6e8ec",
        face: "#f3f4f6",
        line: "#cdd0d6",
        accent: "#d9480f",
        beat: "#0f8f86",
        live: "#087847",
        ink: "#ffffff",
      };
}

export function soundLabel(config: MetronomeConfig): string {
  const sound = soundOf(config.sound);
  if (sound.drums || config.subdivision === 1) return sound.title;
  const sub = SUBDIVISIONS.find((s) => s.value === config.subdivision);
  return `${sound.title}, ${sub?.title.toLowerCase()}`;
}

function beatsRow(view: MetronomeView, c: ReturnType<typeof palette>) {
  const count = view.config.beats;
  const width = 418;
  const spacing = Math.min(64, width / count);
  const r = Math.min(22, spacing * 0.38);
  return Array.from({ length: count }, (_, i) => {
    const cx = 32 + r + i * spacing;
    const active = view.running && view.beat === i;
    const accent = count > 1 && i === 0;
    const color = accent ? c.accent : c.beat;
    const glow = active ? `<circle cx="${cx}" cy="236" r="${r + 7}" fill="${color}" fill-opacity="0.22"/>` : "";
    const stroke = accent && !active ? ` stroke="${c.accent}" stroke-width="2"` : "";
    return `${glow}<circle class="beat${active ? " active" : ""}" cx="${cx}" cy="236" r="${r}" fill="${active ? color : c.track}"${stroke}/>
    <text x="${cx}" y="241" text-anchor="middle" fill="${active ? c.ink : c.muted}" font-size="15" font-weight="650">${i + 1}</text>`;
  }).join("");
}

function pendulum(view: MetronomeView, c: ReturnType<typeof palette>) {
  const cx = 575;
  const pivot = 262;
  const angle = view.running ? (view.abs % 2 === 0 ? -21 : 21) : 0;
  const t = (view.config.bpm - MIN_BPM) / (MAX_BPM - MIN_BPM);
  // As on a real metronome: the higher the weight, the slower the tempo.
  const weight = pivot - (75 + 105 * (1 - t));
  const firstBeat = view.running && view.beat === 0 && view.config.beats > 1;
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const y = 92 + i * 15;
    const w = i % 5 === 0 ? 14 : 8;
    return `<line x1="${cx - w}" y1="${y}" x2="${cx + w}" y2="${y}" stroke="${c.line}" stroke-width="1.5"/>`;
  }).join("");
  return `<path d="M505 300 L550 48 Q575 38 600 48 L645 300 Z" fill="${c.track}"/>
    <path d="M532 284 L561 76 L589 76 L618 284 Z" fill="${c.face}"/>
    ${ticks}
    <g id="pendulum" transform="rotate(${angle} ${cx} ${pivot})">
      <line x1="${cx}" y1="${pivot}" x2="${cx}" y2="68" stroke="${c.fg}" stroke-width="4" stroke-linecap="round"/>
      <rect x="${cx - 15}" y="${weight - 10}" width="30" height="20" rx="5" fill="${firstBeat ? c.accent : c.beat}"/>
    </g>
    <circle cx="${cx}" cy="${pivot}" r="7" fill="${c.fg}"/>
    <rect x="495" y="298" width="160" height="12" rx="4" fill="${c.line}"/>`;
}

export function renderMetronomeSVG(view: MetronomeView): string {
  const c = palette(view.dark);
  const { config } = view;
  const status = view.running
    ? `<text x="450" y="30" text-anchor="end" fill="${c.live}" font-size="12" font-weight="650" letter-spacing="1.5">● PLAYING</text>`
    : `<text x="450" y="30" text-anchor="end" fill="${c.muted}" font-size="12" font-weight="650" letter-spacing="1.5">STOPPED</text>`;
  const tap =
    view.taps > 0
      ? `<rect x="138" y="15" width="${view.taps > 1 ? 112 : 78}" height="22" rx="11" fill="${c.accent}" fill-opacity="0.18"/>
    <text x="150" y="30" fill="${c.accent}" font-size="12" font-weight="650" letter-spacing="1">TAP × ${view.taps}${view.taps > 1 ? " · ⌘T" : ""}</text>`
      : "";
  const level = config.volume / 100;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SVG_WIDTH}" height="${SVG_HEIGHT}" viewBox="0 0 ${SVG_WIDTH} ${SVG_HEIGHT}">
  <title>${config.bpm} BPM, ${meterLabel(config.beats)}, ${soundLabel(config)}, volume ${config.volume}%</title>
  <g font-family="-apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif" style="font-variant-numeric:tabular-nums">
    <text x="32" y="30" fill="${c.muted}" font-size="12" font-weight="650" letter-spacing="2">METRONOME</text>
    ${tap}
    ${status}
    <text x="26" y="142" fill="${c.fg}" font-size="112" font-weight="650" letter-spacing="-4">${config.bpm}<tspan font-size="22" font-weight="500" letter-spacing="1" fill="${c.muted}"> BPM</tspan></text>
    <text x="32" y="180" fill="${c.fg}" font-size="21" font-weight="600">${tempoName(config.bpm)}<tspan fill="${c.muted}" dx="10" font-weight="400" font-size="17">·&#160;&#160;${meterLabel(config.beats)}&#160;&#160;·&#160;&#160;${soundLabel(config)}</tspan></text>
    ${beatsRow(view, c)}
    <text x="32" y="300" fill="${c.muted}" font-size="11" font-weight="600" letter-spacing="1">VOLUME</text>
    <rect x="104" y="292" width="290" height="8" rx="4" fill="${c.track}"/>
    <rect id="volume" x="104" y="292" width="${(290 * level).toFixed(1)}" height="8" rx="4" fill="${c.beat}"/>
    <text x="450" y="300" text-anchor="end" fill="${config.volume === 0 ? c.accent : c.fg}" font-size="13" font-weight="600">${config.volume === 0 ? "Muted" : `${config.volume}%`}</text>
    ${pendulum(view, c)}
    <line x1="32" y1="324" x2="668" y2="324" stroke="${c.line}" stroke-width="1"/>
    <text x="32" y="347" fill="${c.muted}" font-size="12">↵ ${view.running ? "Stop" : "Start"}&#160;&#160;·&#160;&#160;⌘T Tap&#160;&#160;·&#160;&#160;⌘↑ ⌘↓ Tempo&#160;&#160;·&#160;&#160;⌘→ ⌘← Volume&#160;&#160;·&#160;&#160;⌘K More</text>
    <text x="668" y="347" text-anchor="end" fill="${c.muted}" font-size="12">${view.running ? "Keeps playing when Raycast is closed" : ""}</text>
  </g>
</svg>`;
}

export function metronomeMarkdown(view: MetronomeView): string {
  const svg = Buffer.from(renderMetronomeSVG(view)).toString("base64");
  const alt = `${view.config.bpm} BPM`;
  return `![${alt}](data:image/svg+xml;base64,${svg}?raycast-width=${SVG_WIDTH}&raycast-height=${SVG_HEIGHT})`;
}
