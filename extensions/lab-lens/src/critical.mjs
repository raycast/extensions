const nwl =
  "https://www.nwlpathology.nhs.uk/wp-content/uploads/2026/11/Final-day-night-action-limits-NWLP-doc-v2.9-Nov-2026.pdf#page=1";
const tees =
  "https://www.southtees.nhs.uk/services/pathology/haematology-lab/classification-of-critical-results/";
export const limits = [];
function add(ids, unit, low, high, note = "", haem = false) {
  for (const id of ids.split(" "))
    limits.push({
      id,
      unit,
      low,
      high,
      note,
      strict: haem,
      url: haem ? tees : nwl,
      source: haem
        ? "South Tees · New findings"
        : "North West London Pathology · Day policy v2.9 (2026)",
      scope: haem
        ? "New findings. Previous similar results, worsening trends, film findings or bleeding can change communication requirements."
        : "Daytime examples for technically valid adult samples. Previous results can alter notification. Check current local policy and clinical context.",
    });
}
add(
  "Na",
  "mmol/L",
  125,
  150,
  "Adults outside inpatient care. Inpatient limits are ≤120 or ≥155.",
);
add(
  "K",
  "mmol/L",
  2.5,
  6.5,
  "Non-haemolysed samples. The policy specifies a separate low limit below 2.0 for known dialysis patients.",
);
add(
  "Urea",
  "mmol/L",
  null,
  30,
  "First qualifying GP or outpatient result only.",
);
add(
  "Cr Jaffe",
  "µmol/L",
  null,
  354,
  "First qualifying GP or outpatient result only.",
);
add("CO2", "mmol/L", 10, null, "Serum bicarbonate only.");
add(
  "AdjCa",
  "mmol/L",
  1.8,
  3.2,
  "Adjusted calcium. Check the policy if albumin is unavailable.",
);
add("Mg", "mmol/L", 0.4, null);
add("PO4", "mmol/L", 0.3, null);
add(
  "FPG RPG",
  "mmol/L",
  2.5,
  25,
  "Non-antenatal adults without known diabetes. The known-diabetes limits are ≤2.0 or ≥30.",
);
add(
  "NH3",
  "µmol/L",
  null,
  100,
  "Non-haemolysed sample no more than four hours old.",
);
add("ALT AST", "IU/L", null, 600);
add("CK", "IU/L", null, 5000);
add("Amy", "IU/L", null, 400);
add("CRP", "mg/L", null, 300, "Excludes hospital patients.");
add("TSH", "mU/L", null, 50);
add("Hb", "g/L", 75, null, "Additional blood-film rules apply.", true);
add("WBC", "×10⁹/L", null, 30, "", true);
add("Neut", "×10⁹/L", 1, null, "Additional on-call criteria apply.", true);
add("Plt", "×10⁹/L", 50, null, "Additional on-call criteria apply.", true);
add("INR", "ratio", null, 5, "Interpret with anticoagulant history.", true);
export function threshold(t) {
  return (
    [
      t.low === null ? "" : (t.strict ? "<" : "≤") + t.low,
      t.high === null ? "" : (t.strict ? ">" : "≥") + t.high,
    ]
      .filter(Boolean)
      .join(" or ") +
    " " +
    t.unit
  );
}
export function crosses(t, value) {
  return (
    Number.isFinite(value) &&
    ((t.low !== null && (t.strict ? value < t.low : value <= t.low)) ||
      (t.high !== null && (t.strict ? value > t.high : value >= t.high)))
  );
}

export const specialistLimits = [
  [
    "child",
    "Na",
    "≤130 mmol/L",
    "Under 16 · Lower limit. Confirm inpatient policy.",
  ],
  [
    "child",
    "Urea",
    "≥10 mmol/L",
    "Under 16 · First qualifying GP/outpatient result.",
  ],
  [
    "child",
    "Cr",
    "≥200 µmol/L",
    "Under 16 · First qualifying GP/outpatient result.",
  ],
  ["child", "Glucose", "≤1.9 mmol/L", "Birth through 28 days · Lower limit."],
  [
    "child",
    "Glucose",
    "≤2.5 or ≥15 mmol/L",
    "Over 28 days and under 18 · Check known diabetes exceptions.",
  ],
  [
    "child",
    "Bili",
    "≥300 µmol/L",
    "Under one year · Total bilirubin. Never use this for neonatal treatment decisions.",
  ],
  ["child", "DBil", "≥25 µmol/L", "Under six weeks · Conjugated bilirubin."],
  ["child", "ALT", "≥500 IU/L", "Under 16."],
  ["child", "AST", "≥500 IU/L", "Under 16."],
  ["pregnancy", "BA", "≥100 µmol/L", "Bile acids in pregnancy only."],
].map(([population, id, label, note]) => ({
  population,
  id,
  label,
  note,
  url: nwl,
  source: limits[0].source,
}));

import { relation } from "./measure.mjs";
export function notification(id, value, op = "", policy = "both") {
  const t = limits.find((x) => x.id === id);
  if (
    !t ||
    value === undefined ||
    (policy !== "both" && policy !== (t.strict ? "tees" : "nwl"))
  )
    return null;
  const low = relation(value, op, t.low, !t.strict, true);
  const high = relation(value, op, t.high, !t.strict, false);
  const flag =
    low === "yes" ? "Critical low" : high === "yes" ? "Critical high" : null;
  const uncertain = low === "maybe" || high === "maybe";
  if (!flag && !uncertain) return null;
  const label =
    (uncertain ? "Uncertain · " : "") +
    (t.strict ? "South Tees · New" : "NWL · Day") +
    " " +
    threshold(t);
  return {
    flag: flag || "Possible critical",
    label,
    detail: [
      label,
      t.source,
      flag
        ? "Numerical notification limit met."
        : "Reported bound overlaps the notification limit.",
      t.note,
      t.scope,
      "Confirm with the reporting laboratory.",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
