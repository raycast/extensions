import type { Axis, Family, StyleKey } from "../types/catalog";
import type { Selection } from "./css2";
import { nameSome, plural } from "./format";

export const isItalic = (style: StyleKey) => style.endsWith("i");
export const weightOf = (style: StyleKey) => parseInt(style, 10);

/** Which slopes a family has. */
export function slopeKind(family: Family): "both" | "italic" | "upright" {
  const italic = family.styles.some(isItalic);
  const upright = family.styles.some((s) => !isItalic(s));
  return italic && upright ? "both" : italic ? "italic" : "upright";
}

const WEIGHT_NAMES: Record<number, string> = {
  100: "Thin",
  200: "ExtraLight",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "SemiBold",
  700: "Bold",
  800: "ExtraBold",
  900: "Black",
  1000: "ExtraBlack",
};

/** Google's own labels: `"700i"` → "Bold 700 Italic", `"400"` → "Regular 400". */
export function styleLabel(style: StyleKey): string {
  const weight = weightOf(style);
  const name = WEIGHT_NAMES[weight] ?? "Weight";
  return `${name} ${weight}${isItalic(style) ? " Italic" : ""}`;
}

const AXIS_NAMES: Record<string, string> = {
  wght: "Weight",
  wdth: "Width",
  ital: "Italic",
  slnt: "Slant",
  opsz: "Optical Size",
};

/** "Weight 400–700 · Width 75–100 · GRAD −200–150" */
export function axesLabel(axes: Axis[]): string {
  return axes.map((a) => `${AXIS_NAMES[a.tag] ?? a.tag} ${a.min}–${a.max}`).join(" · ");
}

/** "Weight 300–900 · Upright & Italic": what the variable embed contains. */
export function variableSummary(family: Family): string {
  const slopes = { both: "Upright & Italic", italic: "Italic only", upright: "" }[slopeKind(family)];
  return [axesLabel(family.axes), slopes].filter(Boolean).join(" · ");
}

/** The style picker's header: what will be embedded, in words rather than a css2 URL. */
export function describeEmbed(
  family: Family,
  selection: Selection,
  picked: boolean,
): { title: string; detail: string } {
  if (!picked) {
    return family.axes.length > 0
      ? { title: "Embed: Full Family", detail: `Variable · ${variableSummary(family)}` }
      : {
          title: "Embed: Full Family",
          detail: family.styles.length === 1 ? styleLabel(family.styles[0]) : `All ${family.styles.length} styles`,
        };
  }
  if (selection.kind === "variable") return { title: "Embed: Variable", detail: variableSummary(family) };
  const n = selection.styles.length;
  return { title: `Embed: ${plural(n, "Style", "Styles")}`, detail: nameSome(selection.styles.map(styleLabel)) };
}

/** "upright & italic", for a variable family's Styles row. */
export function slopes(family: Family): string {
  return { both: "upright & italic", italic: "italic only", upright: "upright only" }[slopeKind(family)];
}
