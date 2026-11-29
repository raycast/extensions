import type { CalcResponse, FormulaValue } from "./api";

const NAMES: Record<string, string> = {
  classic: "Classic BMI (Quetelet)",
  trefethen: "New BMI (Trefethen)",
  navy: "US Navy",
  deurenberg: "Deurenberg",
  rfm: "Relative Fat Mass (RFM)",
  cunbae: "CUN-BAE",
  coverBailey: "Covert Bailey",
  covertBailey: "Covert Bailey",
  whoFao: "WHO/FAO/UNU",
  mifflinStJeor: "Mifflin-St Jeor",
  harrisBenedict1919: "Harris-Benedict (1919)",
  harrisBenedict1984: "Harris-Benedict (revised 1984)",
  katchMcArdle: "Katch-McArdle",
  peterson: "Peterson",
  robinson: "Robinson",
  miller: "Miller",
  lorentz: "Lorentz",
  devine: "Devine",
  hamwi: "Hamwi",
  broca: "Broca",
  sportsMed: "Sports medicine",
  efsa: "EFSA",
  fnb: "IOM Food and Nutrition Board",
  who: "WHO",
  iom: "IOM (adequate intake)",
  gulati: "Gulati (women)",
  astrand: "Åstrand",
  londeree: "Londeree",
  inbar: "Inbar",
  gellish: "Gellish",
  tanaka: "Tanaka",
  fox: "Fox (220 − age)",
  cooper: "Cooper",
  nes: "Nes",
  rda: "RDA (0.8 g/kg)",
  general: "Active adults",
  preservation: "Muscle preservation / building",
  leanMass: "From lean body mass",
};

export const formulaName = (key: string) => NAMES[key] ?? key;

const KG_TO_LB = 2.20462;

export interface Display {
  headline: string;
  copy: string;
}

function rangeText(low: number, high: number, unit: string): string {
  return (low === high ? `${low} ${unit}` : `${low}–${high} ${unit}`).trim();
}

/** One-line answer for the title and the clipboard. */
export function headline(r: CalcResponse, imperial: boolean): string {
  const x = r.result;
  switch (r.calculator) {
    case "protein":
      return rangeText(x.recommended_low ?? 0, x.recommended_high ?? 0, x.unit);
    case "water":
      return rangeText(x.low_litres ?? 0, x.high_litres ?? 0, "L/day");
    case "ideal-weight":
      if (imperial) return rangeText(Math.round((x.low ?? 0) * KG_TO_LB), Math.round((x.high ?? 0) * KG_TO_LB), "lb");
      return rangeText(x.low ?? 0, x.high ?? 0, x.unit);
    default:
      return rangeText(x.low ?? 0, x.high ?? 0, x.unit);
  }
}

function formulaValue(f: FormulaValue, r: CalcResponse, imperial: boolean): string {
  const unit = r.result.unit;
  if (f.tdee != null) return `${f.tdee} kcal/day (BMR ${f.bmr})`;
  if (f.value == null) return "—";
  if (r.calculator === "ideal-weight" && imperial) return `${Math.round(f.value * KG_TO_LB)} lb`;
  const v = `${f.value} ${unit}`;
  return f.out_of_range ? `${v} (outside the formula's validated range)` : v;
}

const esc = (s: string) => s.replace(/\|/g, "\\|");

export function toMarkdown(r: CalcResponse, title: string, imperial: boolean): string {
  const x = r.result;
  const out: string[] = [`# ${title}: ${headline(r, imperial)}`, ""];

  if (x.band) out.push(`**WHO band:** ${x.band}`, "");
  if (x.category) out.push(`**Category:** ${x.category}`, "");
  if (x.midpoint != null && r.calculator === "tdee") out.push(`**Midpoint:** ${x.midpoint} kcal/day`, "");
  if (x.bmr) out.push(`**BMR:** ${rangeText(x.bmr.low, x.bmr.high, "kcal/day")}`, "");
  if (x.bmi_healthy_range_kg) {
    const h = x.bmi_healthy_range_kg;
    const t = imperial
      ? rangeText(Math.round(h.low * KG_TO_LB), Math.round(h.high * KG_TO_LB), "lb")
      : rangeText(h.low, h.high, "kg");
    out.push(`**Healthy-BMI weight (18.5–24.9):** ${t}`, "");
  }

  if (x.bands?.length) {
    out.push("| Band | g/day |", "|---|---|");
    for (const b of x.bands)
      out.push(
        `| ${esc(formulaName(b.key))}${b.recommended ? " **(for you)**" : ""} | ${rangeText(b.low, b.high, "")} |`,
      );
    out.push("");
  }

  if (x.formulas?.length) {
    out.push("| Formula | Result |", "|---|---|");
    for (const f of x.formulas) out.push(`| ${esc(formulaName(f.key))} | ${esc(formulaValue(f, r, imperial))} |`);
    out.push("");
  }

  if (x.zones_hrmax?.length) {
    out.push("**Training zones (% of max HR)**", "", "| Zone | bpm |", "|---|---|");
    for (const z of x.zones_hrmax) out.push(`| ${z.index} | ${z.low}–${z.high} |`);
    out.push("");
  }

  out.push(
    "The range is the spread between published formulas — none of them is exact for one person.",
    "",
    `[Open the full calculator on wimsta.com](${r.page_url})`,
    "",
    `_${r.disclaimer}_`,
    "",
    `_${r.attribution_notice}_`,
  );
  return out.join("\n");
}
