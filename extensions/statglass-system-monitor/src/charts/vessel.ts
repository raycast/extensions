// The graduated glass vessel, shared with Limitglass: liquid rises with use, with graduation marks and the high and
// critical lines on the glass. Pure.
import { f, text } from "./svg";
import type { ChartTheme } from "./theme";

export type VesselOpts = {
  /** Unique within one SVG (clip path id). */
  id: string;
  /** Fill fraction, 0 to 1. */
  level: number;
  /** Liquid color (a color or a url(#…) paint). */
  color: string;
  /** High and critical levels as fill fractions, drawn as dashed lines across the glass. */
  highLevel?: number;
  critLevel?: number;
  /** Graduation labels (25, 50, 75) beside the glass. */
  labels?: boolean;
};

export function vessel(t: ChartTheme, x: number, y: number, w: number, h: number, o: VesselOpts): string {
  const r = Math.min(w * 0.32, 26);
  const lip = Math.max(2, w * 0.05);
  const inset = Math.max(1.5, w * 0.035);
  const ix = x + inset,
    iw = w - inset * 2,
    itop = y + lip + 2,
    ibot = y + h - inset,
    ih = ibot - itop;
  const level = Math.max(0, Math.min(1, o.level));
  const ly = ibot - ih * level;
  const LY = (frac: number) => ibot - ih * Math.max(0, Math.min(1, frac));
  const body = (bx: number, bw: number, top: number, bottom: number, br: number) =>
    `M${f(bx)} ${f(top)}V${f(bottom - br)}Q${f(bx)} ${f(bottom)} ${f(bx + br)} ${f(bottom)}H${f(bx + bw - br)}Q${f(bx + bw)} ${f(bottom)} ${f(bx + bw)} ${f(bottom - br)}V${f(top)}`;
  const dark = t.appearance === "dark";
  const ticks: string[] = [];
  for (let i = 1; i < 10; i++) {
    const ty = LY(i / 10);
    const long = i % 5 === 0;
    const tw = long ? Math.min(14, iw * 0.3) : Math.min(8, iw * 0.18);
    ticks.push(
      `<line x1="${f(x + w - inset - tw)}" y1="${f(ty)}" x2="${f(x + w - inset)}" y2="${f(ty)}" stroke="${t.fg}" stroke-opacity="${long ? 0.45 : 0.25}" stroke-width="${long ? 1.4 : 1}"/>`,
    );
    if (o.labels && (i === 5 || i === 10))
      ticks.push(text(x + w + 8, ty + 4, `${i * 10}`, { size: 10, fill: t.muted }));
  }
  if (o.labels) {
    ticks.push(text(x + w + 8, LY(0.25) + 4, "25", { size: 10, fill: t.muted }));
    ticks.push(text(x + w + 8, LY(0.75) + 4, "75", { size: 10, fill: t.muted }));
  }
  const dashed = (frac: number | undefined, color: string) =>
    frac === undefined || frac <= 0 || frac >= 1
      ? ""
      : `<line x1="${f(ix)}" y1="${f(LY(frac))}" x2="${f(ix + iw)}" y2="${f(LY(frac))}" stroke="${dark ? "#000" : "#fff"}" stroke-width="3" stroke-opacity="0.55"/><line x1="${f(ix)}" y1="${f(LY(frac))}" x2="${f(ix + iw)}" y2="${f(LY(frac))}" stroke="${color}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  return `<defs><clipPath id="${o.id}"><path d="${body(ix, iw, itop - 1, ibot, Math.max(2, r - inset))}Z"/></clipPath>
<linearGradient id="${o.id}-lit" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="${dark ? 0.16 : 0.3}"/><stop offset="0.45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${dark ? 0.22 : 0.12}"/></linearGradient></defs>
<ellipse cx="${f(x + w / 2)}" cy="${f(y + h + 6)}" rx="${f(w * 0.75)}" ry="7" fill="url(#soft)" opacity="${dark ? 0.5 : 0.2}"/>
<path d="${body(x, w, y, y + h, r)}Z" fill="url(#glass)"/>
<g clip-path="url(#${o.id})">
${
  level > 0.002
    ? `<rect x="${f(ix)}" y="${f(ly)}" width="${f(iw)}" height="${f(ibot - ly + 2)}" fill="${o.color}" fill-opacity="0.88"/>
<rect x="${f(ix)}" y="${f(ly)}" width="${f(iw)}" height="${f(ibot - ly + 2)}" fill="url(#${o.id}-lit)"/>
<ellipse cx="${f(ix + iw / 2)}" cy="${f(ly)}" rx="${f(iw / 2)}" ry="${f(Math.min(5, iw * 0.06))}" fill="#fff" opacity="${dark ? 0.22 : 0.35}"/>`
    : ""
}
<rect x="${f(ix + iw * 0.1)}" y="${f(itop)}" width="${f(Math.max(2, iw * 0.09))}" height="${f(ih * 0.86)}" rx="${f(iw * 0.045)}" fill="#fff" opacity="${dark ? 0.12 : 0.45}"/>
</g>
${dashed(o.highLevel, t.warn)}${dashed(o.critLevel, t.crit)}
<path d="${body(x, w, y, y + h, r)}" fill="none" stroke="${t.fg}" stroke-opacity="${dark ? 0.35 : 0.28}" stroke-width="1.5"/>
<path d="M${f(x - lip)} ${f(y - 1)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + lip * 1.5)}M${f(x + w + lip)} ${f(y - 1)}Q${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + lip * 1.5)}" fill="none" stroke="${t.fg}" stroke-opacity="${dark ? 0.4 : 0.32}" stroke-width="1.5" stroke-linecap="round"/>
${ticks.join("")}`;
}
