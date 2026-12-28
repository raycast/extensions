import { State } from "@lib/haapi";
import { environment } from "@raycast/api";
import { climateLabel } from "./utils";

const SIZE = 320;
const CENTER = SIZE / 2;
const RADIUS = 130;
// the dial leaves a gap at the bottom, angles are clockwise from three o'clock
const START_ANGLE = 135;
const SWEEP_ANGLE = 270;

// the colors of the Home Assistant climate dialog
const MODE_COLORS: Record<string, string> = {
  auto: "#43a047",
  cool: "#2196f3",
  dry: "#ff9800",
  fan_only: "#00bcd4",
  heat: "#ff8100",
  heat_cool: "#ffb300",
};
const OFF_COLOR = "#8a8a8a";

function point(fraction: number) {
  const angle = ((START_ANGLE + SWEEP_ANGLE * fraction) * Math.PI) / 180;
  return { x: CENTER + RADIUS * Math.cos(angle), y: CENTER + RADIUS * Math.sin(angle) };
}

function arc(from: number, to: number, color: string, opacity = 1) {
  const start = point(from);
  const end = point(to);
  const isLarge = SWEEP_ANGLE * (to - from) > 180 ? 1 : 0;
  return `<path d="M ${start.x} ${start.y} A ${RADIUS} ${RADIUS} 0 ${isLarge} 1 ${end.x} ${end.y}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="24" stroke-linecap="round"/>`;
}

function escape(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
}

/**
 * The temperature dial of the Home Assistant climate dialog as markdown image.
 *
 * @param target temperature to show, which can differ from the one of the device while it is adjusted
 * @param note shown below the dial values, such as a hint that the target is not set yet
 */
export function climateDial(state: State, target: number | undefined, note: string | undefined): string {
  const { min_temp: min = 7, max_temp: max = 35, current_temperature: current } = state.attributes;
  const unit = state.attributes.temperature_unit || "°";
  const color = MODE_COLORS[state.state] ?? OFF_COLOR;
  const text = environment.appearance === "dark" ? "#f2f2f7" : "#1c1c1e";
  const fraction = (value: number) => Math.min(Math.max((value - min) / (max - min), 0), 1);
  const label = (y: number, size: number, value: string, fill = text, weight = 400) =>
    `<text x="${CENTER}" y="${y}" font-family="-apple-system, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="middle" fill="${fill}">${escape(value)}</text>`;

  const parts = [arc(0, 1, color, 0.2)];
  if (target !== undefined && max > min) {
    const knob = point(fraction(target));
    if (fraction(target) > 0) {
      parts.push(arc(0, fraction(target), color));
    }
    parts.push(`<circle cx="${knob.x}" cy="${knob.y}" r="9" fill="#ffffff"/>`);
  }
  if (typeof current === "number" && max > min) {
    const dot = point(fraction(current));
    parts.push(`<circle cx="${dot.x}" cy="${dot.y}" r="4" fill="${text}" fill-opacity="0.7"/>`);
  }
  parts.push(label(105, 18, climateLabel(state.state), color, 600));
  parts.push(label(175, 56, target === undefined ? "–" : `${target}${unit}`, text, 600));
  if (typeof current === "number") {
    parts.push(label(215, 18, `Current ${current}${unit}`));
  }
  if (note) {
    parts.push(label(250, 15, note, color));
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">${parts.join("")}</svg>`;
  return `![Climate dial](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}
