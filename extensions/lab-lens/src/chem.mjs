export const mtw =
  "https://www.mtw.nhs.uk/wp-content/uploads/2025/01/Biochemistry-Adult-Reference-Ranges.pdf";
const mmol = "mmol/L",
  umol = "µmol/L",
  enzyme = "U/L";
export const chem = [
  ["K", "Potassium", mmol, [3.5, 5.3], null, "k+"],
  ["Cl", "Chloride", mmol, [95, 108]],
  ["Urea", "Urea", mmol, [2.5, 7.8]],
  [
    "Cr",
    "Creatinine (enzymatic)",
    umol,
    [59, 104],
    [45, 84],
    "creatinine|creat|scr",
  ],
  [
    "Jaffe",
    "Creatinine (Jaffe)",
    umol,
    [62, 106],
    [44, 80],
    "creatinine jaffe",
  ],
  ["Alb", "Albumin", "g/L", [35, 50]],
  ["ALP", "Alkaline phosphatase", enzyme, [30, 130]],
  ["ALT", "Alanine aminotransferase", enzyme, [null, 50], [null, 35]],
  ["AST", "Aspartate aminotransferase", enzyme, [null, 50], [null, 35]],
  ["GGT", "Gamma-glutamyl transferase", "IU/L", [10, 71], [6, 42]],
  ["Bili", "Total bilirubin", umol, [null, 21], null, "bilirubin"],
  ["DBil", "Direct bilirubin", umol, [null, 3]],
  ["TP", "Total protein", "g/L", [60, 80]],
  ["Amy", "Amylase", enzyme, [28, 100]],
  ["Ca", "Total calcium", mmol, [2.15, 2.55], null, "calcium"],
  ["AdjCa", "Adjusted calcium", mmol, [2.2, 2.6], null, "corrected calcium"],
  ["Mg", "Magnesium", mmol, [0.7, 1]],
  ["PO4", "Phosphate", mmol, [0.8, 1.5]],
  ["Urate", "Uric acid", umol, [200, 430], [140, 360]],
  ["CRP", "C-reactive protein", "mg/L", [null, 5]],
  ["CK", "Creatine kinase", "IU/L", [40, 320], [25, 200], "cpk"],
  ["LDH", "Lactate dehydrogenase", enzyme, [135, 225], [135, 214]],
  ["Ferr", "Ferritin", "µg/L", [30, 400], [13, 150]],
  ["Fe", "Iron", umol, [5.8, 34.5]],
  ["TSAT", "Transferrin saturation", "%", [15, 45]],
  ["Tf", "Transferrin", "g/L", [2, 3.6]],
  ["TSH", "Thyroid stimulating hormone", "mU/L", [0.27, 4.2]],
  ["FT3", "Free T3", "pmol/L", [3.1, 6.8]],
  ["FT4", "Free T4", "pmol/L", [11.9, 21.6]],
  ["IgA", "Immunoglobulin A", "g/L", [0.7, 4]],
  ["IgG", "Immunoglobulin G", "g/L", [7, 16]],
  ["IgM", "Immunoglobulin M", "g/L", [0.4, 2.3]],
  ["Osm", "Serum osmolality", "mmol/kg", [275, 295], null, "osmolality"],
  ["NH3", "Ammonia", umol, [null, 40]],
  ["FPG", "Fasting glucose", mmol, [3.5, 5.4], null, "fasting blood glucose"],
  ["RPG", "Random glucose", mmol, [null, 7.7], null, "random blood glucose"],
  ["BA", "Bile acids", umol, [null, 10]],
].map(([id, name, unit, m, f, alias]) => ({
  id,
  name,
  unit,
  m,
  f,
  keys: [id.toLowerCase(), name.toLowerCase(), ...(alias?.split("|") ?? [])],
  url: mtw,
  source: "MTW NHS · Jan 2025",
}));
export const panels = {
  "urine 24h": "UNa UK UCl UCa UMg UPO4 UUrea UUrate UFC",
  "tumour markers": "AFP CA125 CA153 CA199 CgA",
  vitamins: "B1 B2 B6 B12",
  "trace elements": "Zn Se Cp",
  complement: "C3 C4",
  thrombophilia: "PC PS FPS AT DRVVT DRVratio",
  coagulation: "PT APTT TT Fib",
  pancreatic: "Amy Lip",
  anaemia: "Hb MCV MCH RDW Retic Fe Ferr Tf TSAT TIBC B12 Hp LDH",

  "u&e": "Na K Urea Cr Cl",
  ue: "Na K Urea Cr Cl",
  renal: "Na K Urea Cr Cl",
  lft: "ALT AST ALP GGT Bili Alb TP Glob",
  bone: "Ca AdjCa PO4 Mg ALP Alb PTH",
  tft: "TSH FT4 FT3",
  ironstudies: "Fe Tf Ferr TSAT TIBC",
  "iron studies": "Fe Tf Ferr TSAT TIBC",
  immunoglobulins: "IgA IgG IgM",
};
export const tees =
  "https://www.southtees.nhs.uk/services/pathology/tests/full-blood-count-fbc/";
export const alternate = {
  Hb: [
    [120, 180],
    [115, 160],
  ],
  WBC: [[4, 11]],
  RBC: [
    [4.5, 6.5],
    [3.8, 5.8],
  ],
  Hct: [
    [0.4, 0.54],
    [0.37, 0.47],
  ],
  MCV: [[77, 98]],
  MCH: [[27.5, 32.5]],
  Plt: [[150, 400]],
  Lymph: [[1.5, 4]],
  Mono: [[0.2, 0.8]],
  Neut: [[2, 7.5]],
  Eos: [[0.1, 0.4]],
  Baso: [[0, 0.2]],
};
export function profile(lab, choice) {
  const pair = choice === "tees" && alternate[lab.id];
  return pair
    ? { ...lab, m: pair[0], f: pair[1], source: "South Tees NHS", url: tees }
    : lab;
}
export const paedsUrl =
  "https://www.labmed.heartofengland.nhs.uk/images/files/Haematology_reference_ranges_for_neonates_and_paediatrics.pdf";
export const pregnancyUrl =
  "https://www.rightdecisions.scot.nhs.uk/media/2288/anemia-in-pregnancy-and-iron-transfusion-protocol-2023.pdf";
export const special = {
  Hb: [
    ["0–2 days", "135–195"],
    ["2–4 days", "145–225"],
    ["4–8 days", "135–215"],
    ["8 days–3 weeks", "125–205"],
    ["3–5 weeks", "100–180"],
    ["5–9 weeks", "90–140"],
    ["9 weeks–2 years", "100–135"],
    ["2–3 years", "105–135"],
    ["3–7 years", "115–145"],
    ["7–13 years", "115–155"],
    ["13–19 years · M", "130–160"],
    ["13–19 years · F", "120–160"],
  ],
  WBC: [
    ["0–7 days", "10–26"],
    ["8 days–1 year", "6–18"],
    ["1–8 years", "5–15"],
    ["8–13 years", "4.5–13.5"],
    ["13–19 years", "4–11"],
  ],
};
const gasURL =
  "https://laboratories.newcastle-hospitals.nhs.uk/test-directory/blood-gases-arterial/";
const coagURL =
  "https://www.nwlpathology.nhs.uk/wp-content/uploads/2026/01/Pathology-User-guide.pdf#page=75";
const gas = [
  ["pH", "Arterial pH", "", [7.35, 7.42]],
  ["PaCO2", "Arterial carbon dioxide", "kPa", [4.5, 6.1], "pco2"],
  ["PaO2", "Arterial oxygen", "kPa", [11, 14.4], "po2"],
  ["BE", "Arterial base excess", "mmol/L", [-3, 3], "base excess"],
  [
    "HCO3",
    "Arterial actual bicarbonate",
    mmol,
    [21, 25],
    "arterial bicarbonate",
  ],
  ["StdHCO3", "Arterial standard bicarbonate", mmol, [21, 25]],
];
const coag = [
  ["PT", "Prothrombin time", "s", [12.8, 17.4]],
  ["APTT", "Activated partial thromboplastin time", "s", [23.9, 35.5]],
  ["Fib", "Fibrinogen", "g/L", [1.9, 4.3]],
  ["TT", "Thrombin time", "s", [14.4, 18.4]],
  ...[
    [2, 0.78, 1.38],
    [5, 0.78, 1.52],
    [7, 0.61, 1.99],
    [8, 0.52, 2.9],
    [9, 0.59, 2.54],
    [10, 0.96, 1.71],
    [11, 0.67, 1.96],
    [12, 0.38, 1.89],
    [13, 0.64, 1.76],
  ].map(([n, lo, hi]) => [
    "F" + n,
    "Factor " + n + " assay",
    "IU/mL",
    [lo, hi],
    "factor " + n,
  ]),
];
for (const group of [gas, coag]) {
  const abg = group === gas;
  panels[abg ? "abg" : "coag"] = group.map((x) => x[0]).join(" ");
  for (const [id, name, unit, m, alt] of group)
    chem.push({
      id,
      name,
      unit,
      m,
      keys: [id.toLowerCase(), name.toLowerCase(), alt].filter(Boolean),
      source: abg ? "Newcastle NHS · Arterial" : "North West London Pathology",
      url: abg ? gasURL : coagURL,
    });
}
