import { children, pregnancy } from "./extended.mjs";
import { panels, mtw } from "./chem.mjs";
export const additions = [];
function source(source, url) {
  return function (
    id,
    name,
    unit,
    m,
    f = null,
    alias = "",
    rows = [],
    options = {},
  ) {
    const keys = [id, name, ...alias.split("|")]
      .filter(Boolean)
      .map((k) => k.toLowerCase());
    additions.push({ id, name, unit, m, f, keys, source, url, ...options });
    if (rows.length) children[id] = { unit, source, url, rows };
  };
}
const swurl =
  "https://www.swlpath.nhs.uk/wp-content/uploads/2026/12/SWLP-handbook-v15-1.pdf";
const sw = source("South West London Pathology · Adult", swurl + "#page=42");
sw("ApoA1", "Apolipoprotein A1", "g/L", [1.05, 1.75], [1.05, 2.05], "apo a1");
sw("ApoB", "Apolipoprotein B", "g/L", [0.6, 1.4], [0.55, 1.3], "apo b");
sw(
  "UCr",
  "Urine creatinine (24h)",
  "mmol/24h",
  [9, 21],
  [7, 14],
  "urine creatinine",
);
sw(
  "UOx",
  "Urine oxalate (24h)",
  "mmol/24h",
  [0.14, 0.46],
  null,
  "urine oxalate",
);
sw(
  "UProt",
  "Urine protein (24h)",
  "g/24h",
  [0.05, 0.1],
  null,
  "urine protein|24h urine protein",
);
sw(
  "U5HIAA",
  "Urine 5-HIAA (24h)",
  "µmol/24h",
  [null, 50],
  null,
  "5-hiaa|5hiaa",
);
sw(
  "UVMA",
  "Urine VMA (24h)",
  "µmol/24h",
  [null, 35],
  null,
  "vma|vanillylmandelic acid",
);
sw("VitA", "Vitamin A", "µmol/L", [1.05, 2.8], null, "retinol|vit a");
sw("VitE", "Vitamin E", "µmol/L", [11.6, 46.4], null, "tocopherol|vit e");
sw("Hcy", "Fasting homocysteine", "µmol/L", [5, 15], null, "homocysteine");
const maid = source("MTW NHS · Roche", mtw);
maid("CEA", "Carcinoembryonic antigen", "µg/L", [null, 4]);
source("MTW NHS · BRAHMS PCT LIA", mtw + "#page=6")(
  "PCT",
  "Procalcitonin",
  "µg/L",
  [null, 0.49],
);
const bath = source(
  "Royal United Hospitals Bath · Blood gas",
  "https://www.ruh.nhs.uk/pathology/blood_test_info/tubelisting.asp?id=386",
);
bath(
  "iCa",
  "Ionised calcium",
  "mmol/L",
  [1.15, 1.33],
  null,
  "ionized calcium|ca++",
);
bath("COHb", "Carboxyhaemoglobin", "%", [0.5, 1.5], null, "carboxyhemoglobin");
bath("MetHb", "Methaemoglobin", "%", [0, 1.5], null, "methemoglobin");
bath("O2Hb", "Oxyhaemoglobin", "%", [90, 95], null, "oxyhemoglobin");
bath("sO2", "Blood gas oxygen saturation", "%", [94, 98], null, "sao2");
const wirral = source(
  "Wirral NHS · Venous/capillary",
  "https://www.wuth.nhs.uk/media/33449/clinical-biochemistry-handbook-2025v24.pdf#page=58",
);
wirral("vpH", "Venous pH", "pH", [7.32, 7.43], null, "vbg ph", [
  ["Paediatric", "7.31–7.41"],
]);
wirral("vHCO3", "Venous bicarbonate", "mmol/L", [22, 29], null, "vbg hco3", [
  ["Paediatric", "19–28"],
]);
wirral("vBE", "Venous base excess", "mmol/L", [-3, 3], null, "vbg be");
const lipid = source(
  "NHS · Healthy adult guide",
  "https://www.myhealthlondon.nhs.uk/resources/understanding-your-blood-fats-cholesterol-and-triglycerides/",
);
const guide = { guide: true };
lipid(
  "TC",
  "Total cholesterol",
  "mmol/L",
  [null, 5],
  null,
  "cholesterol|chol",
  [],
  guide,
);
lipid(
  "nonHDL",
  "Non-HDL cholesterol",
  "mmol/L",
  [null, 4],
  null,
  "non hdl|non-hdl",
  [],
  guide,
);
lipid("LDL", "LDL cholesterol", "mmol/L", [null, 3], null, "ldl-c", [], guide);
lipid(
  "TG",
  "Fasting triglycerides",
  "mmol/L",
  [null, 1.7],
  null,
  "triglycerides|trigs",
  [],
  guide,
);
sw("HDL", "HDL cholesterol", "mmol/L", [0.9, 1.9], [1.1, 2.6], "hdl-c");
const amino = source(
  "North Bristol & UHBW · Plasma · Adult >18",
  "https://www.nbt.nhs.uk/sites/default/files/document/Appendix%206%20Plasma%20amino%20acid%20age%20related%20reference%20ranges_0.pdf",
);
const ages = [
  "0–1 month",
  "1–6 months",
  "6 months–1 year",
  "1–3 years",
  "3–10 years",
  "10–18 years",
];
const codes =
  "Tau Asp Thr Ser Asn GluAA Gln Pro Gly Ala Cit Val Cys Met Ile Leu Tyr Phe Orn Lys ArgH Arg".split(
    " ",
  );
const aminoData = [
  ["Taurine", 22, 333, 29, 211, 29, 211, 29, 211, 29, 211, 29, 211, 29, 211],
  ["Aspartic acid", 4, 52, 4, 52, 4, 52, 4, 52, 4, 52, 4, 52, 4, 52],
  ["Threonine", 44, 290, 44, 290, 42, 228, 48, 195, 48, 195, 48, 195, 48, 195],
  ["Serine", 66, 231, 66, 231, 66, 231, 66, 231, 66, 231, 66, 231, 66, 231],
  ["Asparagine", 23, 80, 23, 80, 23, 80, 23, 80, 23, 80, 23, 80, 23, 80],
  [
    "Glutamic acid",
    26,
    232,
    26,
    232,
    20,
    180,
    20,
    180,
    20,
    180,
    20,
    180,
    20,
    180,
  ],
  [
    "Glutamine",
    263,
    776,
    263,
    776,
    279,
    695,
    279,
    695,
    279,
    695,
    279,
    695,
    279,
    695,
  ],
  ["Proline", 98, 429, 98, 429, 98, 429, 98, 429, 98, 429, 98, 429, 98, 429],
  [
    "Glycine",
    133,
    455,
    133,
    455,
    133,
    455,
    133,
    455,
    133,
    455,
    133,
    455,
    133,
    455,
  ],
  [
    "Alanine",
    119,
    655,
    145,
    563,
    145,
    563,
    145,
    563,
    165,
    614,
    182,
    606,
    182,
    606,
  ],
  ["Citrulline", 5, 36, 5, 41, 8, 46, 10, 51, 10, 51, 10, 51, 10, 51],
  [
    "Valine",
    46,
    232,
    98,
    316,
    115,
    339,
    115,
    339,
    115,
    339,
    115,
    339,
    115,
    339,
  ],
  ["Cystine", 10, 80, 10, 80, 10, 80, 10, 80, 10, 80, 10, 80, 10, 80],
  ["Methionine", 11, 45, 11, 45, 11, 45, 11, 40, 11, 40, 11, 40, 11, 40],
  ["Isoleucine", 21, 93, 29, 102, 29, 102, 29, 102, 29, 102, 29, 102, 29, 102],
  ["Leucine", 27, 188, 62, 209, 62, 209, 62, 209, 62, 209, 62, 209, 62, 209],
  ["Tyrosine", 30, 130, 34, 127, 34, 127, 34, 127, 34, 127, 34, 127, 34, 127],
  [
    "Phenylalanine",
    28,
    96,
    28,
    96,
    35,
    105,
    35,
    105,
    35,
    105,
    35,
    105,
    35,
    105,
  ],
  ["Ornithine", 11, 167, 34, 151, 24, 139, 24, 139, 24, 139, 24, 139, 24, 139],
  ["Lysine", 64, 276, 64, 276, 73, 250, 73, 250, 73, 250, 73, 250, 73, 250],
  ["Histidine", 34, 105, 47, 108, 47, 108, 47, 108, 47, 108, 47, 108, 47, 108],
  ["Arginine", 4, 119, 17, 149, 17, 149, 17, 149, 17, 149, 17, 149, 17, 149],
];
aminoData.forEach(([name, ...v], i) => {
  const id = "AA" + codes[i];
  amino(
    id,
    "Plasma " + name.toLowerCase(),
    "µmol/L",
    v.slice(-2),
    null,
    name,
    ages.map((age, j) => [age, v.slice(2 * j, 2 * j + 2).join("–")]),
  );
});
const subclass = source(
  "Manchester NHS · Turbidimetry · Adult >18",
  "https://mft.nhs.uk/app/uploads/2025/10/IgG-subclasses.pdf",
);
const ig = [
  ["0-2 years", "1.940-8.420", "0.225-3.000", "0.186-0.853", "0.005-0.784"],
  ["2-4 years", "3.150-9.450", "0.360-2.250", "0.173-0.673", "0.010-0.537"],
  ["4-6 years", "3.060-9.450", "0.605-3.450", "0.099-1.221", "0.018-1.125"],
  ["6-8 years", "2.880-9.180", "0.440-3.750", "0.155-0.853", "0.004-0.992"],
  ["8-10 years", "4.320-10.200", "0.720-4.300", "0.127-0.853", "0.019-0.932"],
  ["10-12 years", "4.230-10.600", "0.760-3.550", "0.173-1.730", "0.016-1.150"],
  ["12-14 years", "3.420-11.500", "1.000-4.550", "0.283-1.250", "0.037-1.360"],
  ["14-18 years", "3.150-8.550", "0.640-4.950", "0.230-1.960", "0.110-1.570"],
  [">18 years", "3.824-9.286", "2.418-7.003", "0.218-1.761", "0.039-0.864"],
];
for (let i = 1; i <= 4; i++)
  subclass(
    "IgG" + i,
    "IgG subclass " + i,
    "g/L",
    ig.at(-1)[i].split("-").map(Number),
    null,
    "igg " + i,
    ig.slice(0, -1).map((r) => [r[0], r[i]]),
  );
const sussex = source(
  "University Hospitals Sussex · Lymphocytes",
  "https://pathology.uhsussex.nhs.uk/pug/?catid=10&id=246%3Acd4-8-counts-t-lymphocyte-subsets&view=article",
);
const cd = [
  ["Adult", "28–57", "300–1400", "10–39", "200–900", "55–83", "700–2100"],
  [
    "1 day–1 week",
    "17–52",
    "400–3500",
    "10–41",
    "200–1900",
    "28–76",
    "600–5000",
  ],
  [
    "1 week–2 months",
    "41–68",
    "1700–5300",
    "9–23",
    "400–1700",
    "60–85",
    "2300–7000",
  ],
  [
    "2–5 months",
    "33–58",
    "1500–5000",
    "11–25",
    "500–1600",
    "48–75",
    "2300–6500",
  ],
  [
    "5–9 months",
    "33–58",
    "1400–5100",
    "13–26",
    "600–2200",
    "50–77",
    "2400–6900",
  ],
  [
    "9–15 months",
    "31–54",
    "1000–4600",
    "12–28",
    "400–2100",
    "54–76",
    "1600–6700",
  ],
  [
    "15–24 months",
    "25–50",
    "900–5500",
    "11–32",
    "400–2300",
    "39–73",
    "1400–8000",
  ],
  ["2–5 years", "23–48", "500–2400", "14–33", "300–1600", "43–76", "900–4500"],
  ["5–10 years", "27–53", "300–2000", "19–34", "300–1800", "55–78", "700–4200"],
  ["10–16 years", "25–48", "400–2100", "9–35", "200–1200", "52–78", "800–3500"],
];
for (const [j, marker] of ["CD4", "CD8", "CD3"].entries()) {
  for (const pct of [true, false]) {
    const i = 2 * j + (pct ? 1 : 2);
    sussex(
      marker + (pct ? "%" : ""),
      marker + (pct ? " percentage" : " absolute count"),
      pct ? "%" : "cells/µL",
      cd[0][i].split("–").map(Number),
      null,
      marker + (pct ? " percent" : " count"),
      cd.slice(1).map((r) => [r[0], r[i]]),
    );
  }
}
for (const [id, unit, ...bands] of [
  ["TSH", "mIU/L", "0.3–4.6", "0.4–4.1", "0.2–3.2"],
  ["FT4", "pmol/L", "12.1–19.6", "9.6–17.0", "8.4–16.0"],
  ["FT3", "pmol/L", "3.8–6.0", "3.2–5.5", "3.1–5.0"],
]) {
  pregnancy[id] = {
    unit,
    source: "Gloucestershire NHS · Pregnancy",
    url: "https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/tests-and-investigations/thyroid-function-tests-tsh-ft4-ft3/",
    rows: bands.map((v, i) => ["Trimester " + (i + 1), v]),
  };
}
for (const [id, ...bands] of [
  ["TC", "3.3–7.3", "4.2–9.3", "4.9–10.8"],
  ["HDL", "1.3–3.1", "1.4–3.4", "1.4–3.3"],
  ["TG", "1.1–3.7", "1.7–4.1", "2.8–7.1"],
]) {
  pregnancy[id] = {
    unit: "mmol/L",
    source:
      "SWLP · Historical pregnancy data (1993) · Fasting status unspecified",
    url: swurl + "#page=58",
    rows: bands.map((v, i) => ["Week " + (12 * i + 12), v]),
  };
}
children.CK = {
  source: "South West London Pathology · Paediatric",
  url: swurl + "#page=57",
  unit: "U/L",
  rows: [["1–13 years", "15–130"]],
};
children.AST = {
  source: "North Bristol · Paediatrics",
  url: "https://www.nbt.nhs.uk/sites/default/files/Paediatric%20reference%20ranges%20-%20Biochemistry.pdf",
  unit: "IU/L",
  rows: [
    ["<6 weeks", "0–122"],
    ["6 weeks–<1 year", "15–77"],
    ["1–2 years", "15–71"],
    ["3–5 years", "15–53"],
    ["6–11 years", "10–50"],
    ["12–16 years", "10–45"],
    ["17+ years", "10–35"],
  ],
};
Object.assign(panels, {
  "amino acids": codes.map((c) => "AA" + c).join(" "),
  "igg subclasses": "IgG1 IgG2 IgG3 IgG4",
  "lymphocyte subsets": "CD3 CD3% CD4 CD4% CD8 CD8%",
  lipids: "TC HDL nonHDL LDL TG",
  "lipid profile": "TC HDL nonHDL LDL TG",
  apolipoproteins: "ApoA1 ApoB",
  vbg: "vpH vHCO3 vBE Lac",
  "co-oximetry": "COHb MetHb O2Hb sO2",
  inflammation: "CRP PCT WBC Neut",
  haemolysis: "Hb Retic LDH Hp Bili DBil",
  "urine 24h": panels["urine 24h"] + " UCr UOx UProt U5HIAA UVMA",
  vitamins: "VitA B1 B2 B6 B12 VitE",
  "tumour markers": panels["tumour markers"] + " CEA",
});
lipid(
  "NFTG",
  "Non-fasting triglycerides",
  "mmol/L",
  [null, 2.3],
  null,
  "nonfasting triglycerides",
  [],
  guide,
);
panels.lipids = panels["lipid profile"] = "TC HDL nonHDL LDL TG NFTG";
for (const [id, path, unit, range] of [
  ["Na", "sodium", "mmol/L", "133–146"],
  ["Cl", "chloride", "mmol/L", "95–108"],
  ["ALT", "alt", "IU/L", "10–35"],
]) {
  children[id] = {
    source: "Oxford University Hospitals · Paediatric plasma",
    unit,
    url:
      "https://www.ouh.nhs.uk/biochemistry/tests/tests-catalogue/" + path + "/",
    rows: [["All ages", range]],
  };
}
children.GGT = {
  source: "Newcastle NHS · Serum",
  unit: "IU/L",
  url: "https://laboratories.newcastle-hospitals.nhs.uk/test-directory/gamma-gt-gamma-glutamyl-transferase-serum/",
  rows: [
    ["0–3 months", "0–200"],
    ["3–6 months", "0–150"],
    ["≥6 months (male)", "0–70"],
    ["≥6 months (female)", "0–45"],
  ],
};
for (const [id, unit, ...bands] of [
  ["MCV", "fL", "81-96", "82-97", "81-99"],
  ["WBC", "×10⁹/L", "5.7-13.6", "5.6-14.8", "5.9-16.9"],
  ["Plt", "×10⁹/L", "174-391", "155-409", "146-429"],
  ["Ferr", "µg/L", "6-130", "2-230", "0-116"],
  ["CRP", "mg/L", "<5", "<5", "<5"],
  ["Bili", "µmol/L", "1.7-6.8", "1.7-13.7", "1.7-18.8"],
  ["ALT", "U/L", "3-30", "2-33", "2-25"],
  ["GGT", "U/L", "2-23", "4-22", "3-26"],
  ["Amy", "U/L", "24-83", "16-73", "15-81"],
  ["BA", "µmol/L", "0-4.9", "0-9.1", "0-11.3"],
]) {
  pregnancy[id] = {
    unit,
    source: "Scottish obstetric handbook · 2019 · Historical teaching data",
    url: "https://admin.rightdecisions.scot.nhs.uk/media/okqjhwuh/ed-obstetric-emergencies.pdf#page=28",
    rows: bands.map((v, i) => ["Trimester " + (i + 1), v]),
  };
}
const cu = source(
  "Newcastle NHS · Serum >19 years",
  "https://laboratories.newcastle-hospitals.nhs.uk/test-directory/copper/",
);
cu("Cu", "Serum copper", "µmol/L", [11, 25.1], null, "copper", [
  ["<4 months", "1.4–7.2"],
  ["4–6 months", "3.9–17.3"],
  ["6 months–9 years", "11.1–27.4"],
  ["9–13 years", "11.2–23.7"],
  ["13–19 years", "11–22.5"],
]);
children.Cu.source = "Newcastle NHS · Serum copper";
source("Newcastle NHS · Urine", children.Cu.url)(
  "UCu",
  "Urine copper (24h)",
  "µmol/24h",
  [null, 0.7],
  null,
  "urine copper",
  [["All ages", "<0.7"]],
);
source(
  "North West London Pathology · ImmunoCAP",
  "https://www.nwlpathology.nhs.uk/test/immunoglobulin-e-ige-total/",
)("IgE", "Total immunoglobulin E", "kU/L", [0, 120], null, "total ige", [
  ["0–14 days", "0–5"],
  [">14 days–3 months", "0–11"],
  [">3 months–2 years", "0–29"],
  [">2–6 years", "0–52"],
  [">6–11 years", "0–63"],
  [">11 years", "0–120"],
]);
source(
  "North West London Pathology · Check paired plasma glucose",
  "https://www.nwlpathology.nhs.uk/test/glucose-csf/",
)("CSFGlu", "CSF glucose", "mmol/L", [1.8, 4.7], null, "csf sugar", [
  ["<4 weeks", "1.5–4.7"],
  [">4 weeks", "1.8–4.7"],
]);
panels["csf"] = "CSFProt CSFGlu";
panels["trace elements"] += " Cu";
panels["urine 24h"] += " UCu";
panels.immunoglobulins += " IgE";
const ox = source(
  "Oxford University Hospitals · May 2026",
  "https://www.ouh.nhs.uk/media/22pfm4ac/biochemistry-reference-ranges.pdf",
);
ox(
  "ACTH",
  "Plasma ACTH (check sampling time)",
  "ng/L",
  [0, 46],
  null,
  "adrenocorticotrophic hormone|adrenocorticotropic hormone",
);
ox("A4", "Androstenedione", "nmol/L", [3, 8], null, "serum androstenedione", [
  ["<10 years", "<1.1"],
  ["≥10 years", "3–8"],
]);
ox(
  "Calcitonin",
  "Plasma calcitonin",
  "ng/L",
  [null, 10],
  null,
  "calcitonin plasma",
);
ox(
  "P1NP",
  "Procollagen type 1 N-terminal propeptide",
  "µg/L",
  [20, 60],
  null,
  "pinp",
);
source(
  "UHB NHS · Abbott",
  "https://www.uhb.nhs.uk/services/pathology/tests-and-ordering-draft/pathology-tests-database/clinical-biochemistry/fructosamine/",
)("Fruct", "Fructosamine", "µmol/L", [205, 285]);
source(
  "South Tees NHS",
  "https://www.southtees.nhs.uk/services/pathology/tests/thyroglobulin-antibody-thyab/",
)(
  "TgAb",
  "Thyroglobulin antibody",
  "IU/mL",
  [null, 40],
  null,
  "anti tg|anti-tg|thyab",
);
source(
  "Liverpool NHS · Total hormone",
  "https://pathlabs.rlbuht.nhs.uk/totalt4_serum_c.htm",
)("TT4", "Total T4", "nmol/L", [60, 150], null, "total thyroxine");
const gl = source(
  "Gloucestershire NHS",
  "https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/haematology/haematology-reference-ranges/",
);
gl("HbA2", "Haemoglobin A2", "%", [1.8, 3.5], null, "hemoglobin a2");
gl(
  "HbF",
  "Fetal haemoglobin",
  "%",
  [0, 2],
  null,
  "fetal hemoglobin|foetal haemoglobin",
);
source(
  "Gloucestershire NHS · Immunochemical",
  "https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/tests-and-investigations/c1-inhibitor-level/",
)(
  "C1INH",
  "C1 esterase inhibitor concentration",
  "g/L",
  [0.21, 0.38],
  null,
  "c1 inhibitor|c1 esterase inhibitor",
);
panels.complement += " C1INH";
panels["haemoglobin fractions"] = "HbA2 HbF";
panels["thyroid antibodies"] = "TPO TgAb";

const seated = source(
  "Newcastle NHS · Seated plasma",
  "https://laboratories.newcastle-hospitals.nhs.uk/test-directory/metanephrines-plasma/",
);
for (const [id, name, alias, ...limits] of [
  ["PMN", "Metanephrine", "metadrenaline", 510, 510, 510, 510],
  ["PNMN", "Normetanephrine", "normetadrenaline", 2540, 2100, 1440, 1180],
  ["3MT", "3-methoxytyramine", "methoxytyramine", 420, 330, 245, 180],
]) {
  seated(
    id,
    "Seated plasma " + name,
    "pmol/L",
    [null, limits[3]],
    null,
    name + "|" + alias + "|plasma " + name,
    ["<3 months", "3–<6 months", "6 months–1 year", ">1 year"].map((s, i) => [
      s,
      "<" + limits[i],
    ]),
  );
}
panels.metanephrines = "PMN PNMN 3MT";
const gut = source(
  "Rotherham NHS · Gut hormone panel",
  "https://www.therotherhamft.nhs.uk/sites/default/files/2024-06/Rotherham%20Test%20Repertoire%20Table.pdf#page=17",
);
for (const [id, name, max] of [
  ["Gastrin", "Gastrin", 40],
  ["Glucagon", "Glucagon", 50],
  ["NTensin", "Neurotensin", 100],
  ["PPan", "Pancreatic polypeptide", 300],
  ["SST", "Somatostatin", 150],
  ["VIP", "Vasoactive intestinal peptide", 30],
  ["CgB", "Chromogranin B", 150],
]) {
  gut(id, name, "pmol/L", [null, max]);
}
panels["gut hormones"] = "Gastrin Glucagon NTensin PPan SST VIP CgA CgB";
function childTable(id, source, url, unit, rows) {
  children[id] = { source, url, unit, rows };
}
const oxpath = "https://www.ouh.nhs.uk/biochemistry/tests/tests-catalogue/";
for (const [id, path, u, r] of [
  ["Osm", "osmolality", "mOsm/kg", "275–295"],
  ["Amy", "amylase", "IU/L", "25–125"],
  ["Lip", "lipase", "IU/L", "8–78"],
]) {
  childTable(id, "Oxford University Hospitals", oxpath + path + "/", u, [
    ["All ages", r],
  ]);
}
childTable(
  "Ca",
  "North West London Pathology · Total calcium",
  "https://www.nwlpathology.nhs.uk/test/calcium-blood/",
  "mmol/L",
  [
    ["<1 month", "2.0–2.7"],
    ["1 month–16 years", "2.2–2.7"],
    [">16 years", "2.2–2.6"],
  ],
);
childTable(
  "VitA",
  "North West London Pathology",
  "https://www.nwlpathology.nhs.uk/test/vitamin-a/",
  "µmol/L",
  [
    ["<1 year", "0.30–1.90"],
    ["1–<11 years", "1.00–1.60"],
    ["11–<16 years", "0.90–1.90"],
    ["16–<19 years", "1.00–2.60"],
  ],
);
childTable(
  "TP",
  "Newcastle NHS · Serum",
  "https://laboratories.newcastle-hospitals.nhs.uk/test-directory/protein-total-serum/",
  "g/L",
  [
    ["0–4 weeks", "41–63"],
    ["4 weeks–6 months", "44–67"],
    ["6 months–1 year", "55–79"],
    ["1–16 years", "57–80"],
    [">16 years", "60–80"],
  ],
);
childTable(
  "Mg",
  "University Hospitals Birmingham",
  "https://www.uhb.nhs.uk/services/pathology/tests-and-ordering-draft/pathology-tests-database/clinical-biochemistry/magnesium/",
  "mmol/L",
  [
    ["<4 weeks", "0.6–1.0"],
    ["4 weeks–16 years", "0.7–1.0"],
  ],
);
const mft =
  "https://mft.nhs.uk/app/uploads/2023/08/Paediatric-Biochemistry-User-Guide-May-2022-v1.1.pdf#page=22";
childTable("Urate", "Manchester NHS · Paediatric", mft, "µmol/L", [
  ["0–14 days", "158–748"],
  ["15 days–<1 year", "88–370"],
  ["1–<12 years", "100–282"],
  ["12–<19 years · M", "150–446"],
  ["12–<19 years · F", "147–342"],
]);
childTable("TG", "Manchester NHS · Fasting", mft, "mmol/L", [
  ["0–1 month", "0.1–0.9"],
  ["2 months–1 year", "0.4–1.4"],
  ["2–17 years", "0–1.7"],
]);
const coagAges = [
  "<4 weeks",
  "1–5 months",
  "6–11 months",
  "1–5 years",
  "6–10 years",
  "11–17 years",
];
for (const [id, unit, ...values] of [
  [
    "PT",
    "s",
    "9.5–12.6",
    "9.7–12.8",
    "9.8–13.0",
    "9.9–13.4",
    "10–14.6",
    "10–14.1",
  ],
  [
    "APTT",
    "s",
    "27.6–45.6",
    "24.8–40.7",
    "25.1–40.7",
    "24.0–39.2",
    "26.9–38.7",
    "24.6–38.4",
  ],
  [
    "Fib",
    "g/L",
    "1.36–3.00",
    "1.41–4.37",
    "1.41–4.37",
    "1.64–4.97",
    "1.71–5.37",
    "1.68–5.29",
  ],
])
  childTable(
    id,
    "IPS · Airedale · " + (id === "Fib" ? "QFA" : "Coagulation"),
    "https://www.airedale-trust.nhs.uk/wp-content/uploads/2024/09/IPS_Path_QD_03-Pathology-Handbook-v-18.0.pdf#page=39",
    unit,
    coagAges.map((s, i) => [s, values[i]]),
  );
for (const [id, u, v] of [
  ["MCHC", "g/L", "320–370"],
  ["RDW", "%", "10–16"],
]) {
  childTable(
    id,
    "Harrogate NHS · Published ages only",
    "https://www.hdft.nhs.uk/wp-content/uploads/2015/12/HDFT-USER-HANDBOOK-rev-012.pdf#page=53",
    u,
    [
      "1 day",
      "14 days",
      "2 months",
      "6 months",
      "1 year",
      "2 years",
      "6 years",
      "12 years",
    ].map((label) => [label, v]),
  );
  children[id].exactAge = true;
}
const trimester = (values) => values.map((v, i) => ["Trimester " + (i + 1), v]);
for (const [id, unit, ...ranges] of [
  ["APTT", "s", "24.8–35.7", "24.6–34.1", "23.5–34.7"],
  ["PT", "s", "8.30–10.20", "8.00–9.77", "7.92–9.57"],
  ["TT", "s", "14.4–17.3", "14.1–16.7", "14.2–17.5"],
  ["Fib", "g/L", "2.76–4.97", "3.14–5.31", "3.44–5.93"],
])
  pregnancy[id] = {
    unit,
    source: "Dai et al. 2023 · Study cohort · Assay specific",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10245598/#Tab2",
    rows: trimester(ranges),
  };
for (const [id, r] of [
  ["Neut", "3.7–11.6"],
  ["Lymph", "1.0–2.9"],
  ["Eos", "0.02–0.39"],
  ["Mono", "0.3–1.1"],
]) {
  pregnancy[id] = {
    unit: "×10⁹/L",
    source: "Dockree et al. · Oxford cohort · 8–40 weeks",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8626574/",
    rows: [["Weeks 8–40", r]],
  };
}
export const gestational = [
  {
    id: "hCG",
    name: "Beta hCG",
    keys: ["hcg", "bhcg", "beta hcg", "β-hcg", "beta-hcg"],
    source:
      "Imperial College Healthcare · Weeks from LMP · No assessment of viability",
    url: "https://www.imperial.nhs.uk/~/media/website/services/cancer-services/gestational-trophoblastic-disease/gtd-clinic-guide-for-clinicians.pdf?la=en#page=13",
    unit: "mIU/mL",
    rows: [
      ["Week 3", "5–50"],
      ["Week 4", "3–426"],
      ["Week 5", "19–7340"],
      ["Week 6", "1080–56500"],
      ["Weeks 7–8", "7650–229000"],
      ["Weeks 9–12", "25700–288000"],
      ["Weeks 13–16", "13300–254000"],
      ["Weeks 17–24", "4060–165400"],
      ["Weeks 25–40", "3640–117000"],
    ],
  },
  {
    id: "Prog",
    name: "Progesterone",
    keys: ["prog", "progesterone"],
    source: "Eastern Pathology Alliance · NNUH",
    url: "https://www.easternpathologyalliance.nhs.uk/tests/progesterone/",
    unit: "nmol/L",
    rows: trimester(["8.9–468.4", "71.5–303.1", "88.7–771.2"]),
  },
];
gestational.push(
  {
    id: "OGTT",
    name: "Gestational diabetes OGTT",
    keys: ["ogtt", "gtt", "glucose tolerance test", "gestational diabetes"],
    unit: "mmol/L",
    source: "NICE NG3 · 75 g OGTT · Either threshold meets the criterion",
    url: "https://www.nice.org.uk/guidance/ng3/chapter/Recommendations",
    rows: [
      ["Fasting plasma", "≥5.6"],
      ["Two-hour plasma", "≥7.8"],
    ],
  },
  {
    id: "ACR",
    name: "Urine ACR in hypertensive pregnancy",
    keys: ["acr", "uacr", "urine acr"],
    unit: "mg/mmol",
    source:
      "NICE NG133 · Hypertension in pregnancy · Assess alongside symptoms and clinical findings",
    url: "https://www.nice.org.uk/guidance/ng133/chapter/Recommendations",
    rows: [["Proteinuria assessment", "≥8"]],
  },
);
