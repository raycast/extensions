import Color from "colorjs.io";
import { RGB, hexToRgb, toHex } from "./color";

export type Vision = "normal" | "protanopia" | "deuteranopia" | "tritanopia" | "achromatopsia";

export const VISIONS: { vision: Vision; title: string; description: string }[] = [
  { vision: "normal", title: "Normal Vision", description: "Typical color vision." },
  { vision: "protanopia", title: "Protanopia", description: "No red cones. Reds look darker. About 1% of men." },
  {
    vision: "deuteranopia",
    title: "Deuteranopia",
    description: "No green cones. Red and green look alike. About 1% of men, and milder forms affect about 5%.",
  },
  { vision: "tritanopia", title: "Tritanopia", description: "No blue cones. Blue and green look alike. Rare." },
  { vision: "achromatopsia", title: "Achromatopsia", description: "No color vision. Only lightness. Very rare." },
];

type Matrix = [number, number, number, number, number, number, number, number, number];

// Machado, Oliveira and Fernandes (2009), severity 1.0. These matrices apply to linear sRGB.
const MACHADO: Record<"protanopia" | "deuteranopia" | "tritanopia", Matrix> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};

function toLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function fromLinear(c: number): number {
  const v = Math.min(1, Math.max(0, c));
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

/** How a color looks with a color vision deficiency. The result is snapped to 8-bit, like the copied hex. */
export function simulate(rgb: RGB, vision: Vision): RGB {
  if (vision === "normal") return rgb;
  const r = toLinear(rgb.r);
  const g = toLinear(rgb.g);
  const b = toLinear(rgb.b);
  let out: [number, number, number];
  if (vision === "achromatopsia") {
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    out = [y, y, y];
  } else {
    const m = MACHADO[vision];
    out = [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
  }
  return hexToRgb(toHex({ r: fromLinear(out[0]), g: fromLinear(out[1]), b: fromLinear(out[2]) }));
}

/** How far apart two colors look, as OKLab ΔE × 100 (about 2 is the smallest visible step). */
export function colorDistance(a: RGB, b: RGB): number {
  return new Color("srgb", [a.r, a.g, a.b]).deltaE(new Color("srgb", [b.r, b.g, b.b]), "OK") * 100;
}

export type Distinctness = "same" | "similar" | "distinct";

/** Tells if two colors can be told apart by hue and lightness, for charts, status colors and links. */
export function distinctness(distance: number): Distinctness {
  if (distance < 5) return "same";
  if (distance < 12) return "similar";
  return "distinct";
}

export const DISTINCTNESS_LABEL: Record<Distinctness, string> = {
  same: "Look the same",
  similar: "Hard to tell apart",
  distinct: "Easy to tell apart",
};
