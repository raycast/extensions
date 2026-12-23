import { special, paedsUrl, pregnancyUrl } from "./chem.mjs";
export const barnsley =
  "https://www.barnsleyhospital.nhs.uk/pathology/blood-sciences/test-repertoire/table";
export const glos =
  "https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/haematology/haematology-reference-ranges/";
const nwl =
  "https://www.nwlpathology.nhs.uk/wp-content/uploads/2021/10/FBC-reference-ranges-HAE-IS-1210-NWL-v1.0.pdf";
function build(source, url, data) {
  return data.map(([id, name, unit, m, f, aliases]) => ({
    id,
    name,
    unit,
    m,
    f,
    source,
    url,
    keys: [id, name, ...aliases.split("|")].map((k) => k.toLowerCase()),
  }));
}
const sussex = "https://pathology.uhsussex.nhs.uk/pug/";
const csf =
  sussex + "biochemistry-immunology/biochemistry-tests/325-csf-protein";
const pcr = "https://www.ouh.nhs.uk/biochemistry/tests/tests-catalogue/pcr/";
export const extended = [
  ...build(
    "Newcastle NHS",
    "https://laboratories.newcastle-hospitals.nhs.uk/test-directory/lipase_serum/",
    [["Lip", "Serum lipase", "U/L", [13, 60], null, "lipase"]],
  ),
  ...build(
    "University Hospitals Sussex",
    sussex + "?id=358%3Aglobulin&view=article",
    [["Glob", "Globulin", "g/L", [18, 36], null, "globulins"]],
  ),
  ...build("University Hospitals Sussex", csf, [
    ["CSFProt", "CSF protein", "mg/L", [150, 450], null, "csf total protein"],
  ]),
  ...build("Oxford University Hospitals", pcr, [
    [
      "UPCR",
      "Urine protein creatinine ratio",
      "mg/mmol",
      [null, 15],
      null,
      "pcr|urine pcr|protein creatinine ratio",
    ],
  ]),

  ...build("Barnsley NHS", barnsley, [
    [
      "PTH",
      "Parathyroid hormone",
      "pmol/L",
      [1.95, 8.49],
      null,
      "parathormone",
    ],
    [
      "AChR",
      "Acetylcholine Receptor Antibodies",
      "nmol/L",
      [0, 0.2],
      null,
      "achr antibody",
    ],
    ["AAT", "Alpha-1-Antitrypsin", "g/L", [1.1, 2.1], null, "a1at"],
    ["AFP", "Alpha-Fetoprotein (AFP)", "kU/L", [0, 6.7], null, "afp"],
    ["UAmy", "Amylase - Urine", "U/L", [0, 650], null, "urine amylase"],
    [
      "ACE",
      "Angiotensin converting enzyme (ACE)",
      "U/L",
      [20, 70],
      null,
      "ace level",
    ],
    ["CCP", "Anti-CCP antibodies", "U/mL", [0, 5], null, "anti ccp|anti-ccp"],
    [
      "B2M",
      "Beta 2-Microglobulin",
      "mg/L",
      [1.2, 2.4],
      null,
      "beta 2 microglobulin",
    ],
    [
      "CO2",
      "Serum bicarbonate",
      "mmol/L",
      [22, 26],
      null,
      "serum bicarbonate|serum hco3",
    ],
    ["Biotinidase", "Biotinidase", "U/L", [2.5, 10.5], null, "biotinidase"],
    ["Br", "Bromide", "mmol/L", [0, 0.25], null, "bromide"],
    ["C3", "C3", "g/L", [0.75, 1.65], null, "complement c3"],
    ["C4", "C4", "g/L", [0.14, 0.54], null, "complement c4"],
    ["Cp", "Caeruloplasmin", "g/L", [0.2, 0.6], null, "ceruloplasmin"],
    ["UCa", "Calcium - Urine", "mmol/24h", [2.5, 7.5], null, "urine calcium"],
    [
      "CA125",
      "Carbohydrate Antigen 125 (CA 125)",
      "kU/L",
      [0, 35],
      null,
      "ca 125",
    ],
    [
      "CA153",
      "Carbohydrate Antigen 153 (CA 153)",
      "kU/L",
      [0, 30],
      null,
      "ca 15-3",
    ],
    [
      "CA199",
      "Carbohydrate Antigen 199 (CA 199)",
      "kU/L",
      [0, 35],
      null,
      "ca 19-9",
    ],
    ["UCl", "Chloride - Urine", "mmol/24h", [110, 250], null, "urine chloride"],
    ["CgA", "Chromogranin A", "pmol/L", [0, 60], null, "chromogranin"],
    [
      "UFC",
      "Cortisol - Urine",
      "nmol/24h",
      [10, 147],
      null,
      "urine cortisol|urine free cortisol",
    ],
    [
      "CrCl",
      "Creatinine clearance (24h collection)",
      "mL/min",
      [70, 170],
      null,
      "measured creatinine clearance|creatinine clearance",
    ],
    [
      "EPO",
      "Erythropoietin Levels (Serum)",
      "mIU/mL",
      [3, 18],
      null,
      "erythropoietin",
    ],
    [
      "GBM",
      "Glomerular Basement Membrane Abs (GBM)",
      "U/mL",
      [0, 20],
      null,
      "anti gbm|anti-gbm",
    ],
    ["Hp", "Haptoglobin", "g/L", [0.4, 2.8], null, "haptoglobin"],
    [
      "UOsm",
      "Osmolality - Urine",
      "mmol/kg",
      [50, 1200],
      null,
      "urine osmolality",
    ],
    [
      "UPO4",
      "Phosphate - Urine",
      "mmol/24h",
      [15, 50],
      null,
      "urine phosphate",
    ],
    ["UK", "Potassium (Urine)", "mmol/24h", [25, 125], null, "urine potassium"],
    ["RF", "Rheumatoid Factor", "U/mL", [0, 13], null, "rheumatoid factor"],
    ["Se", "Selenium", "µmol/L", [0.61, 1.24], null, "selenium"],
    ["UNa", "Sodium (Urine)", "mmol/24h", [40, 220], null, "urine sodium"],
    [
      "B1",
      "Thiamine (Vitamin B1)",
      "nmol/L",
      [66.5, 200],
      null,
      "thiamine|vitamin b1",
    ],
    [
      "Thyroglobulin",
      "Thyroglobulin",
      "µg/L",
      [1.4, 78],
      null,
      "thyroglobulin",
    ],
    [
      "TPO",
      "Thyroid peroxidase antibodies",
      "U/L",
      [0, 35],
      null,
      "tpo antibodies|anti-tpo",
    ],
    [
      "TTG",
      "Tissue Transglutaminase",
      "U/mL",
      [0, 10],
      null,
      "anti ttg|coeliac",
    ],
    [
      "TIBC",
      "Total Iron Binding Capacity",
      "µmol/L",
      [45, 81],
      null,
      "iron binding capacity",
    ],
    ["Tryptase", "Tryptase", "µg/L", [2, 14], null, "mast cell tryptase"],
    ["UUrea", "Urea (Urine)", "mmol/24h", [250, 600], null, "urine urea"],
    ["UMg", "Urine Magnesium", "mmol/24h", [2.4, 6.5], null, "urine magnesium"],
    ["UUrate", "Urine Urate", "mmol/24h", [1.5, 4.5], null, "urine urate"],
    ["B12", "Vitamin B12", "ng/L", [211, 911], null, "cobalamin|vitamin b12"],
    ["B2", "Vitamin B2", "nmol/gHb", [1, 3.4], null, "riboflavin|vitamin b2"],
    ["B6", "Vitamin B6", "nmol/L", [35, 110], null, "pyridoxine|vitamin b6"],
    ["Zn", "Zinc", "µmol/L", [7.2, 20.43], null, "zinc"],
    [
      "Lac",
      "Venous lactate",
      "mmol/L",
      [0.6, 2.5],
      null,
      "lactate|vbg lactate",
    ],
  ]),
  ...build("North West London Pathology", nwl, [
    [
      "MCHC",
      "Mean cell haemoglobin concentration",
      "g/L",
      [315, 350],
      null,
      "mean corpuscular haemoglobin concentration",
    ],
    [
      "RDW",
      "Red cell distribution width",
      "%",
      [10, 16],
      [10, 15.9],
      "red cell width",
    ],
  ]),
  ...build("Gloucestershire NHS", glos, [
    [
      "Retic",
      "Reticulocyte percentage",
      "%",
      [0.5, 2],
      null,
      "reticulocytes|retics",
    ],
    [
      "DRVVT",
      "Dilute Russell viper venom time",
      "s",
      [30, 50],
      null,
      "drvvt time",
    ],
    [
      "DRVratio",
      "DRVVT ratio",
      "ratio",
      [0.8, 1.2],
      null,
      "dilute russell ratio",
    ],
    ["PS", "Total protein S", "%", [62, 156], null, "protein s total"],
    ["FPS", "Free protein S", "%", [72, 123], [55, 124], "protein s free"],
    ["PC", "Protein C activity", "%", [70, 140], null, "protein c"],
    ["AT", "Antithrombin", "%", [83, 128], null, "antithrombin iii"],
    ["PV", "Plasma viscosity", "mPa·s", [1.5, 1.72], null, "viscosity"],
  ]),
];
const childChem = {
  Alb: {
    unit: "g/L",
    rows: [
      ["<1 year", "30-45"],
      ["1-16 years", "30-50"],
    ],
  },
  ALP: {
    unit: "U/L",
    rows: [
      ["<2 weeks", "83-248"],
      ["2 weeks-<1 year", "122-469"],
      ["1-<10 years", "142-335"],
      ["10-<13 years", "129-417"],
      ["13-<15 years (male)", "116-468"],
      ["13-<15 years (female)", "57-254"],
      ["15-<17 years (male)", "82-331"],
      ["15-<17 years (female)", "50-117"],
      ["17-<19 years (male)", "55-149"],
      ["17-<19 years (female)", "45-87"],
    ],
  },
  NH3: {
    unit: "µmol/L",
    rows: [
      ["<28 days", "<100"],
      ["28 days-<16 years", "<50"],
    ],
  },
  Ca: {
    unit: "mmol/L",
    rows: [
      ["<1 month", "2.00-2.70"],
      ["1 month-<1 year", "2.20-2.70"],
    ],
  },
  AdjCa: {
    unit: "mmol/L",
    rows: [
      ["<1 year", "Calculation deemed unreliable"],
      ["≥1 year", "2.20-2.60"],
    ],
  },
  Jaffe: {
    unit: "µmol/L",
    rows: [
      ["<1 month", "21-75"],
      ["1 month-<1 year", "15-37"],
      ["1 year-<3 years", "21-36"],
      ["3-<5 years", "27-42"],
      ["5-<7 years", "28-52"],
      ["7-<9 years", "35-53"],
      ["9-<11 years", "34-65"],
      ["11-<13 years", "46-70"],
      ["13-<15 years", "50-77"],
    ],
  },
  Cr: {
    unit: "µmol/L",
    rows: [
      ["<1 month", "27-77"],
      ["1 month- <1 year", "14-34"],
      ["1 year-<3 years", "15-31"],
      ["3-<5 years", "23-37"],
      ["5-<7 years", "25-42"],
      ["7-<9 years", "30-47"],
      ["9-<11 years", "29-56"],
      ["11-<13 years", "39-60"],
      ["13-<15 years", "40-68"],
    ],
  },
  Ferr: {
    unit: "µg/L",
    rows: [
      ["<1 month", "150-450"],
      ["1 month-<4 month", "80-500"],
      ["4 months-<16 years", "20-200"],
    ],
  },
  FT3: {
    unit: "pmol/L",
    rows: [
      ["<7 days", "2.7-9.7"],
      ["1 week-<4 months", "3.0-9.3"],
      ["4 months-<1 year", "3.3-9.0"],
      ["1-<7 years", "3.7-8.5"],
      ["7-<12 years", "3.9-8.0"],
      ["12-<21 years", "3.9-7.7"],
    ],
  },
  FT4: {
    unit: "pmol/L",
    rows: [
      ["<1 month", "16.0-50.0"],
      ["1-<4 month", "11.0-28.3"],
      ["4 month-<1 year", "11.0-25.6"],
      ["1-<7 years", "11.0-22.8"],
      ["7-<12 years", "11.0-21.5"],
      ["12-<17 years", "11.0-21.0"],
      [">17 years", "11.9-21.6"],
    ],
  },
  FPG: { unit: "mmol/L", rows: [["<19 years", "3.5-6.0"]] },
  IgA: {
    unit: "g/L",
    rows: [
      ["<2 years", "0.0-0.83"],
      ["2-<4 years", "0.2-1.0"],
      ["4-<7 years", "0.27-1.95"],
      ["7-<10 years", "0.34-3.05"],
      ["10-<12 years", "0.53-2.04"],
      ["12-<14 years", "0.58-3.58"],
      ["14-<16 years", "0.47-2.49"],
      ["16-<20 years", "0.61-3.48"],
    ],
  },
  IgG: {
    unit: "g/L",
    rows: [
      ["<2 years", "2.32-14.11"],
      ["2-<4 years", "4.53-9.16"],
      ["4-<7 years", "5.04-14.64"],
      ["7-<10 years", "5.72-14.74"],
      ["10-<12 years", "6.98-15.6"],
      ["12-<14 years", "7.59-15.49"],
      ["14-<16 years", "7.16-17.11"],
      ["16-<20 years", "5.49-15.84"],
    ],
  },
  IgM: {
    unit: "g/L",
    rows: [
      ["<2 years", "0.0-1.45"],
      ["2-<4 years", "0.19-1.46"],
      ["4-<7 years", "0.24-2.10"],
      ["7-<10 years", "0.31-2.08"],
      ["10-<12 years", "0.31-1.79"],
      ["12-<14 years", "0.35-2.39"],
      ["14-<16 years", "0.15-1.88"],
      ["16-<20 years", "0.23-2.59"],
    ],
  },
  Fe: {
    unit: "µmol/L",
    rows: [
      ["<14 years", "5.8-34.5"],
      ["14-<19 years (female)", "6.0-30.0"],
      ["14-<19 years (male)", "8.0-31.0"],
    ],
  },
  LDH: {
    unit: "IU/L",
    rows: [
      ["<15 days", "0-1128"],
      ["15 days-<1 year", "0-424"],
      ["1-<10 years", "0-305"],
      ["10-<15 years (female)", "0-260"],
      ["10-<15 years (male)", "0-270"],
      ["15-<19 years", "0-240"],
    ],
  },
  Mg: {
    unit: "mmol/L",
    rows: [
      ["<4 weeks", "0.60-1.00"],
      ["4 weeks-<1 year", "0.70-1.00"],
    ],
  },
  PO4: {
    unit: "mmol/L",
    rows: [
      ["<4 weeks", "1.30-2.60"],
      ["4 weeks-<1 year", "1.30-2.40"],
      ["1-<16 years", "0.90-1.80"],
    ],
  },
  K: {
    unit: "mmol/L",
    rows: [
      ["<4 weeks", "3.4-6.0"],
      ["4 weeks-<1 year", "3.5-5.7"],
      ["1-<16 years", "3.5-5.0"],
    ],
  },
  TP: {
    unit: "g/L",
    rows: [
      ["<1 week", "46-70"],
      ["1 week-<7 months", "44-76"],
      ["7 months-<1 year", "51-73"],
      ["1-<3 years", "56-75"],
    ],
  },
  Tf: {
    unit: "g/L",
    rows: [
      ["<9 weeks", "1.1-2.4"],
      ["9 weeks-<1 year", "1.2-3.5"],
      ["1-<19 years", "2.4-3.7"],
    ],
  },
  TSH: {
    unit: "mU/L",
    rows: [
      ["<7 days", "0.70-15.2"],
      ["1 week-<4 months", "0.72-11.0"],
      ["4 months-<1 year", "0.73-8.35"],
      ["1-<7 years", "0.70-5.97"],
      ["7-<12 years", "0.60-4.84"],
      ["12-<21 years", "0.51-4.30"],
    ],
  },
  Urea: {
    unit: "mmol/L",
    rows: [
      ["<4 weeks", "0.8-5.5"],
      ["4 weeks-<1 year", "1.0-5.5"],
      ["1-<16 years", "2.5-6.5"],
    ],
  },
  B12: {
    unit: "pmol/L",
    rows: [
      ["<1 year", "124-1236"],
      ["1-<12 years", "261-1180"],
      ["12-<19 years", "199-835"],
    ],
  },
};
const childBlood = {
  RBC: [
    ["0-1 day", "4.00-5.50"],
    ["1-7 days", "3.90-5.40"],
    ["7 days - 1 month", "3.40-6.30"],
    ["1 month -3 months", "3.00-5.30"],
    ["3 months – 6 months", "3.30-5.00"],
    ["6 months- 1 year", "3.90-5.30"],
    ["1 – 2 years", "4.10-5.30"],
    ["2-6 years", "4.2-5.00"],
    ["6-12 years", "3.1-5.1"],
  ],
  Hct: [
    ["0-1 day", "0.420-0.600"],
    ["1-7 days", "0.360-0.600"],
    ["7 days - 1 month", "0.300-0.660"],
    ["1 month -3 months", "0.270-0.550"],
    ["3 months – 6 months", "0.270-0.400"],
    ["6 months- 1 year", "0.310-0.410"],
    ["1 – 2 years", "0.330-0.410"],
    ["2-6 years", "0.340-0.400"],
    ["6-12 years", "0.320-0.430"],
  ],
  MCV: [
    ["0-1 day", "97.0-115.0"],
    ["1-7 days", "95.0-112.0"],
    ["7 days - 1 month", "85.0-110.0"],
    ["1 month -3 months", "82.0-97.0"],
    ["3 months – 6 months", "70.0-88.0"],
    ["6 months- 1 year", "70.0-85.0"],
    ["1 – 2 years", "71.0-84.0"],
    ["2-6 years", "73.0-86.0"],
    ["6-12 years", "75.0-89.5"],
  ],
  MCH: [
    ["0-1 day", "31.0-39.0"],
    ["1-7 days", "31.0-37.0"],
    ["7 days - 1 month", "29.0-36.0"],
    ["1 month -3 months", "25.0-32.0"],
    ["3 months – 6 months", "23.0-30.0"],
    ["6 months- 1 year", "25.0-35.0"],
    ["1 – 2 years", "23.0-31.0"],
    ["2-6 years", "24.0-30.0"],
    ["6-12 years", "25.6-30.9"],
  ],
  Neut: [
    ["0-1 day", "2.0-23.5"],
    ["1-7 days", "2.0-9.0"],
    ["7 days - 1 month", "1.2-9.0"],
    ["1 month -3 months", "1.2-9.0"],
    ["3 months - 6months", "0.7-4.7"],
    ["6 months- 1 year", "1.1-5.6"],
    ["1-2 years", "1.5-8.0"],
    ["2-6 years", "1.5-8.0"],
    ["6-12 years", "1.5-7.0"],
  ],
  Lymph: [
    ["0-1 day", "2.0-10.0"],
    ["1-7 days", "2.0-8.0"],
    ["7 days - 1 month", "2.0-9.0"],
    ["1 month -3 months", "2.0-9.0"],
    ["3 months - 6months", "1.5-10.5"],
    ["6 months- 1 year", "3.2-11.3"],
    ["1-2 years", "4.0-10.0"],
    ["2-6 years", "1.5-7.0"],
    ["6-12 years", "1.5-4.0"],
  ],
  Mono: [
    ["0-1 day", "0.2-2.0"],
    ["1-7 days", "0.2-2.2"],
    ["7 days - 1 month", "0.2-2.0"],
    ["1 month -3 months", "0.2-2.0"],
    ["3 months - 6months", "0.2-2.0"],
    ["6 months- 1 year", "0.2-1.0"],
    ["1-2 years", "0.2-1.0"],
    ["2-6 years", "0.2-1.0"],
    ["6-12 years", "0.2-1.0"],
  ],
  Eos: [
    ["0-1 day", "0.0-0.8"],
    ["1-7 days", "0.0-0.8"],
    ["7 days - 1 month", "0.0-0.8"],
    ["1 month -3 months", "0.0-0.6"],
    ["3 months - 6months", "0.0-0.4"],
    ["6 months- 1 year", "0.1-1.0"],
    ["1-2 years", "0.1-1.0"],
    ["2-6 years", "0.1-0.4"],
    ["6-12 years", "0.1-0.4"],
  ],
  Baso: [
    ["0-1 day", "0.0-0.1"],
    ["1-7 days", "0.0-0.1"],
    ["7 days - 1 month", "0.0-0.1"],
    ["1 month -3 months", "0.0-0.1"],
    ["3 months - 6months", "0.0-0.1"],
    ["6 months- 1 year", "0.0-0.1"],
    ["1-2 years", "0.0-0.1"],
    ["2-6 years", "0.0-0.1"],
    ["6-12 years", "0.0-0.1"],
  ],
  Plt: [
    ["0-1 day", "150-350"],
    ["1-7 days", "150-450"],
    ["7 days-1 month", "150-500"],
    ["1 - 3 month", "150-550"],
    ["3 months – 2 years", "200-450"],
    ["2-12 years", "200-450"],
  ],
};
const pregnancyChem = {
  Na: {
    unit: "mmol/l",
    rows: [
      ["Week 12", "131 - 139"],
      ["Week 24", "133 - 139"],
      ["Week 36", "133 - 139"],
    ],
  },
  K: {
    unit: "mmol/l",
    rows: [
      ["Week 12", "3.3 - 4.8"],
      ["Week 24", "3.3 - 4.8"],
      ["Week 36", "3.3 - 4.8"],
    ],
  },
  Cl: {
    unit: "mmol/l",
    rows: [
      ["Week 12", "99 - 109"],
      ["Week 24", "99 - 109"],
      ["Week 36", "99 - 109"],
    ],
  },
  CO2: {
    unit: "mmol/l",
    rows: [
      ["Week 12", "18 - 26"],
      ["Week 24", "18 - 26"],
      ["Week 36", "18 - 26"],
    ],
  },
  Urea: {
    unit: "mmol/l",
    rows: [
      ["Week 12", "1.6 - 5.0"],
      ["Week 24", "1.6 - 4.3"],
      ["Week 36", "0.9 - 4.5"],
    ],
  },
  Cr: {
    unit: "µmol/l",
    rows: [
      ["Week 12", "25 - 80"],
      ["Week 24", "25 - 75"],
      ["Week 36", "22 - 93"],
    ],
  },
  Alb: {
    unit: "g/l",
    rows: [
      ["Week 12", "33 - 43"],
      ["Week 24", "29 - 37"],
      ["Week 36", "28 - 36"],
    ],
  },
  ALP: {
    unit: "U/l",
    rows: [
      ["Week 12", "20 - 90"],
      ["Week 24", "30 - 100"],
      ["Week 36", "70 - 270"],
    ],
  },
  Urate: {
    unit: "µmol/l",
    rows: [
      ["Week 12", "70 - 250"],
      ["Week 24", "115 - 250"],
      ["Week 36", "145 - 360"],
    ],
  },
};
export const children = {},
  pregnancy = {
    Hb: {
      source: "Wishaw · Anaemia thresholds (2023)",
      url: pregnancyUrl,
      unit: "g/L",
      rows: [
        ["Trimester 1", "<110"],
        ["Trimester 2 or 3", "<105"],
      ],
    },
  };
for (const [id, rows] of Object.entries(special))
  children[id] = {
    source: "Birmingham and Solihull · HAE.N019 v9.1",
    url: paedsUrl,
    unit: id === "Hb" ? "g/L" : "×10⁹/L",
    rows,
  };
for (const [id, rows] of Object.entries(childBlood))
  children[id] = {
    source: "North West London Pathology · HAE-IS-1210",
    url: nwl,
    unit: { RBC: "×10¹²/L", Hct: "L/L", MCV: "fL", MCH: "pg" }[id] || "×10⁹/L",
    rows,
  };
children.Retic = {
  source: "Gloucestershire NHS",
  url: glos,
  unit: "%",
  rows: [
    ["Full term infant", "2–6"],
    ["Children", "0.5–2"],
  ],
};
for (const [id, entry] of Object.entries(childChem))
  children[id] = {
    ...entry,
    source: "Maidstone & Tunbridge Wells · Paediatrics",
    url: "https://www.mtw.nhs.uk/wp-content/uploads/2025/07/Biochemistry-Paediatric-Reference-Ranges.pdf",
  };
for (const [id, entry] of Object.entries(pregnancyChem))
  pregnancy[id] = {
    ...entry,
    source: "Liverpool · Historical study (1997) · Teaching only",
    url: "https://pathlabs.rlbuht.nhs.uk/chempregranges.htm",
  };

children.CSFProt = {
  source:
    "University Hospitals Sussex · Blood contamination invalidates result",
  url: csf,
  unit: "mg/L",
  rows: [
    ["Newborn", "400–1200"],
    ["Under 1 month", "200–800"],
    ["Over 1 month", "150–450"],
  ],
};
pregnancy.UPCR = {
  source: "Oxford University Hospitals · Pregnancy",
  url: pcr,
  unit: "mg/mmol",
  rows: [["Pregnancy", "<30"]],
};
