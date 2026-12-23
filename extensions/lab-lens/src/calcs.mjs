const niddk =
  "https://www.niddk.nih.gov/research-funding/research-programs/kidney-clinical-research-epidemiology/laboratory/glomerular-filtration-rate-equations/";
const paper = (id) => "https://pmc.ncbi.nlm.nih.gov/articles/PMC" + id + "/";
const gas =
  "https://www.msdmanuals.com/professional/nephrology/acid-base-regulation-and-disorders/acid-base-disorders";
const pressure = "https://www.ncbi.nlm.nih.gov/books/NBK538226/";
const osm =
  "https://pathology.uhsussex.nhs.uk/pug/biochemistry-immunology/biochemistry-tests/412-osmolality-serum";
const renal =
  "Adults with stable kidney function only. Excludes pregnancy and AKI. Muscle mass can distort estimates. Do not use for dose selection.";
const fields = {
  age: ["Age (years)", 18, 120],
  sex: ["Equation sex", ["m", "f"]],
  cr: ["Creatinine (µmol/L)", 10, 4000],
  cys: ["Cystatin C (mg/L)", 0.01, 20],
  weight: ["Weight (kg)", 15, 500],
  height: ["Height (cm)", 80, 250],
  sbp: ["Systolic (mmHg)", 1, 350],
  dbp: ["Diastolic (mmHg)", 1, 250],
  pulse: ["Heart rate (/min)", 1, 350],
  qt: ["QT (ms)", 50, 1000],
  rr: ["RR interval (ms)", 150, 5000],
  cigarettes: ["Cigarettes per day", 0, 300],
  years: ["Years smoked", 0, 110],
  volume: ["Volume (mL)", 1, 20000],
  abv: ["Alcohol (% ABV)", 0, 100],
  na: ["Na (mmol/L)", 50, 250],
  cl: ["Cl (mmol/L)", 10, 220],
  hco: ["Bicarbonate (mmol/L)", 1, 80],
  urea: ["Urea (mmol/L)", 0, 250],
  glucose: ["Glucose (mmol/L)", 0, 200],
  measured: ["Measured osmolality (mOsm/kg)", 100, 800],
  ast: ["AST (U/L)", 0, 50000],
  alt: ["ALT (U/L)", 0.1, 50000],
  plt: ["Platelets (×10⁹/L)", 0.1, 4000],
  resp: ["Respiratory rate (/min)", 0, 120],
  confusion: ["New disorientation or AMT ≤8", ["yes", "no"]],
};
export const calculators = [];
function add(
  id,
  title,
  spec,
  unit,
  formula,
  url,
  fn,
  note = "Adult study calculation. Confirm inputs and applicability.",
  digits = 2,
) {
  const inputs = spec.split(" ").map((k) => ({
    key: k,
    title: fields[k][0],
    min: fields[k][1],
    max: fields[k][2],
  }));
  calculators.push({ id, title, inputs, unit, formula, url, fn, note, digits });
}
add(
  "bmi",
  "Body mass index",
  "weight height",
  "kg/m²",
  "kg ÷ (cm / 100)²",
  "https://www.nhs.uk/health-assessment-tools/calculate-your-body-mass-index/calculate-bmi-for-adults",
  (w, h) => w / (h / 100) ** 2,
  "Adults only. Excludes pregnancy. BMI does not measure body composition.",
  1,
);
add(
  "bsa",
  "Body surface area · Mosteller",
  "weight height",
  "m²",
  "√(kg × cm ÷ 3600)",
  paper(9891482),
  (w, h) => Math.sqrt((w * h) / 3600),
);
add(
  "dubois",
  "Body surface area · Du Bois",
  "weight height",
  "m²",
  "0.007184 × kg^0.425 × cm^0.725",
  paper(9891482),
  (w, h) => 0.007184 * w ** 0.425 * h ** 0.725,
);
add(
  "pack years",
  "Smoking exposure",
  "cigarettes years",
  "pack-years",
  "Cigarettes per day × years ÷ 20",
  "https://v2.datadictionary.nhs.uk/data_dictionary/data_field_notes/e/estimated_pack_years_de.asp%40shownav%3D0.html",
  (c, y) => (c * y) / 20,
);
add(
  "alcohol",
  "UK alcohol units",
  "volume abv",
  "units",
  "mL × ABV (%) ÷ 1000",
  "https://www.nhs.uk/live-well/alcohol-advice/calculating-alcohol-units/",
  (v, a) => (v * a) / 1000,
);
add(
  "map",
  "Mean arterial pressure",
  "sbp dbp",
  "mmHg",
  "(SBP + 2 × DBP) ÷ 3",
  pressure,
  (s, d) => (s + 2 * d) / 3,
  "Approximation at normal heart rates.",
  1,
);
add(
  "pp",
  "Pulse pressure",
  "sbp dbp",
  "mmHg",
  "SBP − DBP",
  pressure,
  (s, d) => s - d,
);
add(
  "shock",
  "Shock index",
  "pulse sbp",
  "",
  "Heart rate ÷ SBP",
  paper(6698590),
  (h, p) => h / p,
);
add(
  "qtc",
  "QTc · Bazett",
  "qt rr",
  "ms",
  "QT (ms) ÷ √(RR in seconds)",
  paper(4539410),
  (q, r) => q / Math.sqrt(r / 1000),
  "Use RR in milliseconds. Less reliable at extreme rates.",
  0,
);
add(
  "fridericia",
  "QTc · Fridericia",
  "qt rr",
  "ms",
  "QT (ms) ÷ ∛(RR in seconds)",
  paper(4539410),
  (q, r) => q / Math.cbrt(r / 1000),
  "Use RR in milliseconds. Check rhythm and QT measurement.",
  0,
);
add(
  "ag",
  "Anion gap",
  "na cl hco",
  "mmol/L",
  "Na − (Cl + HCO₃)",
  gas,
  (n, c, b) => n - c - b,
  "Excludes potassium. No albumin adjustment.",
);
add(
  "winter",
  "Winter’s formula",
  "hco",
  "mmHg ± 2",
  "1.5 × HCO₃ + 8, expected range ±2",
  gas,
  (b) => 1.5 * b + 8,
  "Expected arterial CO₂ in metabolic acidosis only.",
);
add(
  "osmolality calc",
  "Calculated serum osmolality",
  "na urea glucose",
  "mOsm/kg",
  "2 × Na + urea + glucose",
  osm,
  (n, u, g) => 2 * n + u + g,
  "Estimate without potassium or ethanol. Use mmol/L throughout.",
);
add(
  "osm gap",
  "Osmolal gap",
  "measured na urea glucose",
  "mOsm/kg",
  "Measured − (2 × Na + urea + glucose)",
  osm,
  (m, n, u, g) => m - (2 * n + u + g),
  "No ethanol adjustment. Cannot exclude toxic ingestion.",
);
add(
  "fib4",
  "FIB-4 index",
  "age ast alt plt",
  "",
  "Age × AST ÷ (platelets × √ALT)",
  "https://www.hepatitisc.uw.edu/page/clinical-calculators/fib-4",
  (a, s, l, p) => (a * s) / (p * Math.sqrt(l)),
  "Adult fibrosis risk score. Age and acute illness can confound interpretation.",
);
const gunit = "mL/min/1.73 m²";
const power = (x, low, high) => Math.min(x, 1) ** low * Math.max(x, 1) ** high;
const ratio = (sex, cr) => cr / 88.4 / (sex === "f" ? 0.7 : 0.9);
for (const old of [true, false]) {
  const version = old ? "2009" : "2021";
  add(
    "egfr" + version,
    "eGFR · CKD-EPI " + version + " creatinine",
    "age sex cr",
    gunit,
    old
      ? "141 × min(r,1)^α × max(r,1)^−1.209 × 0.993^age × (1.018 if female). r = creatinine ÷ 88.4 ÷ (0.7 F or 0.9 M). α = −0.329 F or −0.411 M. No ethnicity multiplier."
      : "142 × min(r,1)^α × max(r,1)^−1.2 × 0.9938^age × (1.012 if female). r = creatinine ÷ 88.4 ÷ (0.7 F or 0.9 M). α = −0.241 F or −0.302 M.",
    old
      ? "https://www.ukkidney.org/clinical-resources/ckd-guide-resources/primary-care/diagnosis/testing-for-ckd/"
      : niddk + "adults",
    (age, s, c) => {
      const f = s === "f",
        r = ratio(s, c);
      return old
        ? 141 *
            power(r, f ? -0.329 : -0.411, -1.209) *
            0.993 ** age *
            (f ? 1.018 : 1)
        : 142 *
            power(r, f ? -0.241 : -0.302, -1.2) *
            0.9938 ** age *
            (f ? 1.012 : 1);
    },
    renal,
    1,
  );
}
add(
  "egfrcys",
  "eGFR · CKD-EPI 2012 cystatin C",
  "age sex cys",
  gunit,
  "133 × min(Cys/0.8,1)^−0.499 × max(Cys/0.8,1)^−1.328 × 0.996^age × 0.932 if female",
  niddk + "adults",
  (a, s, c) =>
    133 * power(c / 0.8, -0.499, -1.328) * 0.996 ** a * (s === "f" ? 0.932 : 1),
  renal,
  1,
);
add(
  "egfrboth",
  "eGFR · CKD-EPI 2021 combined",
  "age sex cr cys",
  gunit,
  "135 × min(r,1)^α × max(r,1)^−0.544 × min(y,1)^−0.323 × max(y,1)^−0.778 × 0.9961^age × (0.963 if female). r = creatinine ÷ 88.4 ÷ (0.7 F or 0.9 M), y = cystatin C ÷ 0.8. α = −0.219 F or −0.144 M.",
  niddk + "adults",
  (a, s, c, y) =>
    135 *
    power(ratio(s, c), s === "f" ? -0.219 : -0.144, -0.544) *
    power(y / 0.8, -0.323, -0.778) *
    0.9961 ** a *
    (s === "f" ? 0.963 : 1),
  renal,
  1,
);
add(
  "crcl",
  "Creatinine clearance · Cockcroft–Gault",
  "age sex weight cr",
  "mL/min",
  "(140 − age) × kg × (1.23 male or 1.04 female) ÷ creatinine (µmol/L)",
  "https://sps.nhs.uk/articles/calculating-kidney-function/",
  (a, s, w, c) => ((140 - a) * w * (s === "f" ? 1.04 : 1.23)) / c,
  renal + " Select appropriate weight independently.",
  1,
);
for (const hospital of [true, false]) {
  add(
    hospital ? "curb65" : "crb65",
    hospital ? "CURB-65 · Hospital" : "CRB-65 · Primary care",
    "age confusion resp sbp dbp" + (hospital ? " urea" : ""),
    hospital ? "/ 5" : "/ 4",
    "One each for age ≥65, confusion, respiratory rate ≥30, BP (SBP <90 or DBP ≤60)" +
      (hospital ? ", urea >7 mmol/L" : ""),
    "https://www.nice.org.uk/guidance/ng250/chapter/recommendations",
    (a, c, r, s, d, u) =>
      [
        a >= 65,
        c === "yes",
        r >= 30,
        s < 90 || d <= 60,
        hospital && u > 7,
      ].filter(Boolean).length,
    "Adult community-acquired pneumonia only. Use alongside clinical judgement.",
    0,
  );
}
const pe = [
  "Leg swelling with deep vein tenderness",
  "PE more likely than another diagnosis",
  "Pulse >100/min",
  "Immobile >3 days or surgery in past 4 weeks",
  "Previous DVT or PE",
  "Haemoptysis",
  "Cancer treated within 6 months, active treatment or palliation",
];
const points = [3, 3, 1.5, 1.5, 1.5, 1, 1];
pe.forEach(
  (x, i) => (fields["pe" + i] = [x + " (+" + points[i] + ")", ["yes", "no"]]),
);
add(
  "wells pe",
  "Wells · Pulmonary embolism",
  "pe0 pe1 pe2 pe3 pe4 pe5 pe6",
  "points",
  "Sum selected points. >4 likely, ≤4 unlikely by the two-level score.",
  "https://www.nice.org.uk/guidance/ng158",
  (...args) =>
    args.reduce((sum, v, i) => sum + (v === "yes" ? points[i] : 0), 0),
  "For suspected PE in non-pregnant adults. The score alone cannot rule out PE.",
  1,
);
export function calculate(c, raw) {
  if (raw.length !== c.inputs.length)
    throw Error("Complete all fields in the order shown.");
  const data = {};
  const args = c.inputs.map(({ key, title, min, max }, i) => {
    const val = String(raw[i] ?? "")
      .trim()
      .toLowerCase();
    if (Array.isArray(min)) {
      if (!min.includes(val))
        throw Error(title + " · choose " + min.join(" or "));
      return val;
    }
    const suffix = {
      height: "cm",
      weight: "kg",
      qt: "ms",
      rr: "ms",
      age: "y",
      abv: "%",
      volume: "ml",
    }[key];
    const number =
      suffix && val.endsWith(suffix) ? val.slice(0, -suffix.length) : val;
    if (
      !/^(?:\d+\.?\d*|\.\d+)$/.test(number) ||
      +number < min ||
      +number > max ||
      (key === "age" && !Number.isInteger(+number))
    )
      throw Error(
        title +
          " · expected " +
          min +
          "–" +
          max +
          (key === "age" ? " in whole years" : ""),
      );
    data[key] = +number;
    return +number;
  });
  if (data.sbp <= data.dbp)
    throw Error("Systolic pressure must exceed diastolic pressure.");
  const value = c.fn(...args);
  if (!Number.isFinite(value)) throw Error("Check inputs.");
  return +value.toFixed(c.digits) + " " + c.unit;
}
function checklist(id, title, criteria, formula, url, note) {
  const keys = criteria.map(([text, points], i) => {
    const k = id.replaceAll(" ", "") + i;
    fields[k] = [
      text + " (" + (points > 0 ? "+" : "") + points + ")",
      ["yes", "no"],
    ];
    return k;
  });
  add(
    id,
    title,
    keys.join(" "),
    "points",
    formula,
    url,
    (...values) =>
      values.reduce(
        (total, x, i) => total + (x === "yes" ? criteria[i][1] : 0),
        0,
      ),
    note,
    0,
  );
}
checklist(
  "wells dvt",
  "Wells · Deep vein thrombosis",
  [
    ["Cancer treated in last 6 months, active or palliative", 1],
    ["Leg paresis, paralysis or recent plaster immobilisation", 1],
    [
      "Bedbound ≥3 days recently or major surgery with general/regional anaesthesia within 12 weeks",
      1,
    ],
    ["Tenderness over deep veins", 1],
    ["Whole leg swollen", 1],
    ["Calf ≥3 cm larger than unaffected side", 1],
    ["Pitting oedema confined to affected leg", 1],
    ["Non-varicose superficial collaterals", 1],
    ["Documented prior DVT", 1],
    ["Another diagnosis at least as likely", -2],
  ],
  "Sum points. ≥2 likely, ≤1 unlikely by the two-level score.",
  "https://www.nice.org.uk/guidance/ng158",
  "Suspected DVT in non-pregnant adults. Score alone cannot exclude DVT.",
);
for (const fever of [true, false]) {
  const questions = fever
    ? [
        "Fever within 24 hours",
        "Tonsillar pus",
        "Presents within 3 days of onset",
        "Marked tonsil inflammation",
        "Neither cough nor coryza",
      ]
    : [
        "Tonsillar exudate",
        "Tender anterior cervical nodes",
        "Fever above 38 °C by history",
        "Cough absent",
      ];
  checklist(
    fever ? "feverpain" : "centor",
    fever ? "FeverPAIN" : "Centor · Original",
    questions.map((x) => [x, 1]),
    "One point per criterion. Maximum " + questions.length + ".",
    "https://www.nice.org.uk/guidance/ng84",
    "Acute sore throat. Does not establish diagnosis or antibiotic need.",
  );
}
