import { fbcOrder, panelKey } from "./directory.mjs";
import { normalise, adultAge, classify } from "./measure.mjs";
import { additions } from "./specialties.mjs";
import { extended } from "./extended.mjs";
import { chem, panels } from "./chem.mjs";
const base =
  "https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/tests-and-investigations/";
const count = "×10⁹/L";
export const labs = [
  ["Hb", "Haemoglobin", "g/L", [130, 180], [115, 165], "hgb|hemoglobin"],
  ["Na", "Serum sodium", "mmol/L", [133, 146], null, "sodium|na+"],
  ["Plt", "Platelet count", count, [140, 400], null, "platelets|platelet"],
  ["WBC", "White cell count", count, [3.6, 11], null, "wcc|white blood cells"],
  [
    "RBC",
    "Red cell count",
    "×10¹²/L",
    [4.5, 6.5],
    [3.8, 5.8],
    "red blood cells",
  ],
  ["Hct", "Haematocrit", "L/L", [0.4, 0.54], [0.37, 0.47], "hematocrit|pcv"],
  ["MCV", "Mean cell volume", "fL", [80, 100], null, "mean corpuscular volume"],
  [
    "MCH",
    "Mean cell haemoglobin",
    "pg",
    [27, 32],
    null,
    "mean corpuscular hemoglobin",
  ],
  ["Neut", "Neutrophils", count, [1.8, 7.5], null, "anc"],
  ["Lymph", "Lymphocytes", count, [1, 4], null, "lym"],
  ["Mono", "Monocytes", count, [0.2, 0.8], null, "monos"],
  ["Eos", "Eosinophils", count, [0.1, 0.4], null, "eosin"],
  ["Baso", "Basophils", count, [0.02, 0.1], null, "basos"],
].map(([id, name, unit, m, f, aliases]) => ({
  id,
  name,
  unit,
  m,
  f,
  keys: [id.toLowerCase(), name.toLowerCase(), ...aliases.split("|")],
  source: "Gloucestershire NHS",
  url: base + (id === "Na" ? "sodium-na/" : "full-blood-count-fbc/"),
}));

labs.push(...chem, ...extended, ...additions);
for (const lab of labs) {
  lab.name = lab.name.replace(/haem/g, "hem").replace(/Haem/g, "Hem");
  lab.keys = [
    ...new Set([
      ...lab.keys,
      ...lab.keys.map((key) => key.replace(/haem/g, "hem")),
    ]),
  ];
}
const fbc = fbcOrder.split(" ").map((id) => labs.find((x) => x.id === id));
const synonyms = {
  Na: "sodium serum",
  FPG: "fasting plasma glucose|fasting sugar",
  RPG: "random plasma glucose",
  FT3: "free triiodothyronine|ft3 serum",
  FT4: "free thyroxine",
  Bili: "tbil",
  DBil: "conjugated bilirubin",
  PT: "protime",
  APTT: "ptt",
  Urate: "serum urate",
  CRP: "c reactive protein",
  AdjCa: "corr ca",
  WBC: "white count|white blood cell count",
  Neut: "neuts",
  Lymph: "lymphs",
  Plt: "plts",
  ALP: "alk phos",
  CO2: "serum co2",
  Ca: "serum calcium",
  TSH: "thyrotropin",
};
for (const l of labs)
  if (synonyms[l.id]) l.keys.push(...synonyms[l.id].split("|"));
export const interval = (pair) =>
  pair[0] === null ? "< " + pair[1] : pair.join("–");

const names = [...new Set(labs.flatMap((l) => l.keys))].sort(
  (a, b) => b.length - a.length,
);
export function orderLab(input) {
  const q = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q.includes(" ") || Object.hasOwn(panels, q)) return q;
  const padded = " " + q + " ";
  for (const key of names) {
    const at = padded.indexOf(" " + key + " ");
    if (at === 0) return q;
    if (at > 0) {
      const before = q.slice(0, at).trim(),
        after = q.slice(at + key.length).trim();
      return [key, before, after].filter(Boolean).join(" ");
    }
  }
  return q;
}
export function search(input, extra = []) {
  const parsed = adultAge(normalise(input));
  if (
    parsed.age > 120 ||
    (parsed.age && /\b\d+\s*(?:years?|yrs?|y|mo|wk|d)\b/i.test(parsed.input))
  )
    return { items: [], error: "Use one age up to 120 years." };
  const q =
    panelKey(parsed.input.toLowerCase().trim()) || orderLab(parsed.input);
  const pool = extra.length ? [...labs, ...extra] : labs;
  if (/^bicarbonate( |$)/.test(q))
    return q === "bicarbonate"
      ? { items: labs.filter((l) => ["CO2", "HCO3", "StdHCO3"].includes(l.id)) }
      : {
          items: [],
          error: "Specify serum bicarbonate or arterial bicarbonate.",
        };
  if (q === "fbc" || q === "cbc") return { items: fbc };
  const panel = Object.hasOwn(panels, q) ? panels[q] : null;
  if (panel)
    return {
      items: panel.split(" ").map((id) => labs.find((x) => x.id === id)),
    };
  const lab =
    pool.find((x) => x.keys.includes(q)) ||
    pool
      .filter((x) => x.keys.some((k) => q.startsWith(k + " ")))
      .sort(
        (a, b) =>
          Math.max(
            ...b.keys.filter((k) => q.startsWith(k + " ")).map((k) => k.length),
          ) -
          Math.max(
            ...a.keys.filter((k) => q.startsWith(k + " ")).map((k) => k.length),
          ),
      )[0];
  if (!lab)
    return { items: labs.filter((x) => x.keys.some((k) => k.includes(q))) };
  const key = lab.keys
    .filter((k) => q === k || q.startsWith(k + " "))
    .sort((a, b) => b.length - a.length)[0];
  const tokens = q
    .slice(key.length)
    .trim()
    .replace(
      /^(.*?)(\d)(mg\/dl|g\/dl|mmol\/l|[μµu]mol\/l|g\/l|%)($| )/,
      "$1$2 $3$4",
    )
    .split(" ")
    .filter(Boolean);
  let sex, value, unit;
  let op = "";
  for (let t of tokens) {
    t = t.replace(/^=/, "");
    if (/^[<>≤≥]/.test(t)) {
      if (op || !/^[<>≤≥][+-]?(?:\d+\.?\d*|\.\d+)$/.test(t))
        return { items: [], error: "Check inequality." };
      op = t[0];
      t = t.slice(1);
    }
    if (!sex && /^(m|male|f|female)$/.test(t)) sex = t[0];
    else if (
      value === undefined &&
      /^(?:\d+\.?\d*|\.\d+)$/.test(t) &&
      Number.isFinite(+t)
    )
      value = +t;
    else if (
      ["BE", "vBE"].includes(lab.id) &&
      value === undefined &&
      /^[+-]\d+(?:\.\d+)?$/.test(t) &&
      Number.isFinite(+t)
    )
      value = +t;
    else if (
      !unit &&
      (normalizeUnit(t) === normalizeUnit(lab.unit) ||
        Object.hasOwn(conversions[lab.id] || {}, normalizeUnit(t)))
    )
      unit = t;
    else
      return {
        items: [],
        error: "Use one value with its unit. Try hb m 90, hb 5y 110 or tsh t2.",
      };
  }
  if (unit && value === undefined)
    return { items: [], error: "Enter a value with the unit." };
  if (unit) value = convert(lab, value, unit);
  if (value !== undefined && (!Number.isFinite(value) || value > 1000000))
    return {
      items: [],
      error: "Value outside supported input limits. Check units.",
    };
  if (
    ["Cr", "Jaffe"].includes(lab.id) &&
    value !== undefined &&
    value < 10 &&
    !unit
  )
    return {
      items: [],
      error:
        "Confirm creatinine in µmol/L. Specify mg/dL explicitly to convert.",
    };
  if (lab.id === "Hct" && value > 1)
    return { items: [], error: "Use a fraction in L/L, e.g. hct 0.42." };
  if (lab.id === "Hb" && value !== undefined && value < 25 && !unit)
    return {
      items: [],
      error: "Confirm the Hb unit, for example hb m 9 g/dL or hb m 9 g/L.",
    };
  return {
    items: [lab],
    sex,
    value,
    ...(op ? { op } : {}),
    ...(parsed.age ? { age: parsed.age } : {}),
  };
}
export function rows(lab, sex, value, op = "") {
  return (lab.f ? ["m", "f"].filter((s) => !sex || sex === s) : ["all"]).map(
    (s) => {
      const bounds = s === "f" ? lab.f : lab.m;
      return {
        label: lab.guide
          ? "Healthy adult guide"
          : s === "all"
            ? "Adult"
            : s === "m"
              ? "Adult male"
              : "Adult female",
        range: interval(bounds) + " " + lab.unit,
        status: classify(bounds, value, op),
      };
    },
  );
}

export const conversions = {
  ALT: { "iu/l": 1 },
  AST: { "iu/l": 1 },
  CK: { "u/l": 1 },
  Amy: { "iu/l": 1 },
  Hb: { "g/dl": 10 },
  MCHC: { "g/dl": 10 },
  Alb: { "g/dl": 10 },
  TP: { "g/dl": 10 },
  Hct: { "%": 0.01 },
  Cr: { "mg/dl": 88.4 },
  Jaffe: { "mg/dl": 88.4 },
  Bili: { "mg/dl": 17.1 },
  DBil: { "mg/dl": 17.1 },
  FPG: { "mg/dl": 1 / 18.02 },
  RPG: { "mg/dl": 1 / 18.02 },
  TC: { "mg/dl": 1 / 38.67 },
  LDL: { "mg/dl": 1 / 38.67 },
  HDL: { "mg/dl": 1 / 38.67 },
  nonHDL: { "mg/dl": 1 / 38.67 },
  TG: { "mg/dl": 1 / 88.57 },
  NFTG: { "mg/dl": 1 / 88.57 },
  CRP: { "mg/dl": 10 },
  Ferr: { "ng/ml": 1 },
};
const normalizeUnit = (s) =>
  s
    .toLowerCase()
    .replace(/[μµ]/g, "u")
    .replace(/^x10\^?9\//, "×10⁹/")
    .replace(/^x10\^?12\//, "×10¹²/");
export function convert(lab, value, unit = "") {
  const u = normalizeUnit(unit);
  if (
    !u &&
    ((lab.id === "Hb" && value < 25) ||
      (["Cr", "Jaffe"].includes(lab.id) && value < 10))
  )
    return NaN;
  const factor =
    !u || u === normalizeUnit(lab.unit) ? 1 : conversions[lab.id]?.[u];
  const result = Number((value * factor).toPrecision(14));
  if (
    !Number.isFinite(result) ||
    Math.abs(result) > 1e6 ||
    (lab.id === "Hct" && result > 1)
  )
    return NaN;
  return result;
}
