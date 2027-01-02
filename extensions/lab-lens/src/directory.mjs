import "./specialties.mjs";

import { panels } from "./chem.mjs";
export const fbcOrder =
  "Hb WBC Plt RBC Hct MCV MCH MCHC RDW Neut Lymph Mono Eos Baso";
const definitions = [
  ["Full Blood Count", fbcOrder, "", "FBC"],
  [
    "Urea & Electrolytes",
    "Na K Urea Cr Cl CO2 Jaffe Osm",
    "eGFR|Cystatin C",
    "U&E",
  ],
  [
    "Liver Function Tests",
    "Bili ALT ALP Alb AST GGT DBil TP Glob BA NH3",
    "",
    "LFT",
  ],
  ["Inflammatory Markers", "CRP PCT PV", "ESR"],
  ["Coagulation Screen", "PT APTT Fib TT", "INR|D-dimer"],
  ["Bone & Mineral Profile", "Ca AdjCa iCa PO4 Mg PTH P1NP", "Vitamin D"],
  [
    "Thyroid Function Tests",
    "TSH FT4 FT3 TT4 TPO TgAb Thyroglobulin",
    "",
    "TFT",
  ],
  [
    "Glucose & Diabetes",
    "FPG RPG Fruct",
    "HbA1c|Glucose|Blood ketones|Insulin|C-peptide",
  ],
  ["Lipid Profile", "TC HDL nonHDL LDL TG NFTG ApoA1 ApoB", "Cholesterol"],
  [
    "Iron Studies & Hematinics",
    "Ferr Fe Tf TSAT TIBC B12",
    "Folate|Active B12",
  ],
  ["Cardiac & Muscle Markers", "CK", "Troponin I|Troponin T|NT-proBNP"],
  ["Arterial Blood Gases", "pH PaCO2 PaO2 HCO3 StdHCO3 BE", "", "ABG"],
  ["Venous Blood Gases & Lactate", "vpH vHCO3 vBE Lac", "", "VBG"],
  ["Co-oximetry", panels["co-oximetry"]],
  ["Pancreatic Enzymes", "Amy Lip"],
  ["Hemolysis & Red Cell Studies", "Retic LDH Hp HbA2 HbF EPO"],
  [
    "Clotting Factors & Thrombophilia",
    "F2 F5 F7 F8 F9 F10 F11 F12 F13 PC PS FPS AT DRVVT DRVratio",
  ],
  [
    "Reproductive Hormones",
    "A4",
    "FSH|LH|Estradiol|Progesterone|Prolactin|Testosterone|SHBG|Beta hCG|Anti-Müllerian hormone",
  ],
  [
    "Adrenal & Endocrine Tests",
    "ACTH PMN PNMN 3MT Calcitonin",
    "Cortisol|Morning cortisol assessment|17-hydroxyprogesterone|Aldosterone and renin",
  ],
  ["Gut Hormones", "Gastrin Glucagon NTensin PPan SST VIP CgA CgB"],
  ["Tumor Markers", "AFP CA125 CA153 CA199 CEA B2M", "PSA"],
  ["Rheumatology & Autoimmunity", "Urate RF CCP TTG GBM AChR ACE"],
  [
    "Immunoglobulins & Allergy",
    "IgG IgA IgM IgE IgG1 IgG2 IgG3 IgG4 Tryptase",
    "Serum free light chains",
  ],
  ["Complement & Lymphocyte Subsets", "C3 C4 C1INH CD3 CD3% CD4 CD4% CD8 CD8%"],
  ["Vitamins & Trace Elements", "VitA B1 B2 B6 VitE Zn Se Cu Cp Hcy"],
  ["Metabolic Tests & Amino Acids", "AAT Biotinidase " + panels["amino acids"]],
  [
    "Drug Monitoring & Toxicology",
    "Br",
    "Amikacin level|Amiodarone level|Carbamazepine level|Digoxin level|Flecainide level|Gentamicin level|Lamotrigine level|Lithium level|Paracetamol level|Phenobarbitone level|Phenytoin level|Quinine level|Theophylline level|Valproate level|Vancomycin level",
  ],
  ["Urine Tests", "UPCR UOsm UAmy", "Urine ACR|Urine microscopy"],
  ["24-Hour Urine Collections", "CrCl " + panels["urine 24h"]],
  ["Cerebrospinal Fluid", "CSFProt CSFGlu", "", "CSF"],
  [
    "Other Body Fluids & Stool",
    "",
    "Pleural fluid|Ascitic fluid|Synovial fluid|Faecal calprotectin|Faecal elastase|FIT",
  ],
];
export const directory = definitions.map(([title, ids, notes = "", abbr]) => ({
  title: abbr ? title + " (" + abbr + ")" : title,
  ids: ids.split(" ").filter(Boolean),
  notes: notes.split("|").filter(Boolean),
}));
export function sections(items, notes = [], getId = (x) => x.id) {
  const byId = new Map(items.map((x) => [getId(x), x]));
  const byName = new Map(notes.map((x) => [x[1], x]));
  function take(map, keys) {
    return keys.flatMap((key) => {
      const item = map.get(key);
      map.delete(key);
      return item ? [item] : [];
    });
  }
  const groups = directory.map((g) => ({
    title: g.title,
    items: take(byId, g.ids),
    notes: take(byName, g.notes),
  }));
  groups.push({
    title: "Additional References",
    items: [...byId.values()],
    notes: [...byName.values()],
  });
  return groups.filter((g) => g.items.length || g.notes.length);
}
export const panelGroups = [
  [
    "Routine Blood Tests",
    [
      ["fbc", "Full Blood Count", "FBC"],
      ["u&e", "Urea & Electrolytes", "U&E"],
      ["lft", "Liver Function Tests", "LFT"],
      ["inflammation", "Inflammatory Markers"],
      ["coagulation", "Coagulation Screen"],
      ["bone", "Bone Profile"],
      ["tft", "Thyroid Function Tests", "TFT"],
      ["lipids", "Lipid Profile"],
      ["iron studies", "Iron Studies"],
      ["pancreatic", "Pancreatic Enzymes"],
    ],
  ],
  [
    "Hematology",
    [
      ["anaemia", "Anemia Screen"],
      ["haemolysis", "Hemolysis Screen"],
      ["haemoglobin fractions", "Hemoglobin Fractions"],
      ["coag", "Extended Coagulation & Factors"],
      ["thrombophilia", "Thrombophilia"],
    ],
  ],
  [
    "Blood Gases",
    [
      ["abg", "Arterial Blood Gases", "ABG"],
      ["vbg", "Venous Blood Gases", "VBG"],
      ["co-oximetry", "Co-oximetry"],
    ],
  ],
  [
    "Specialist Blood Tests",
    [
      ["vitamins", "Vitamins"],
      ["trace elements", "Trace Elements"],
      ["apolipoproteins", "Apolipoproteins"],
      ["thyroid antibodies", "Thyroid Antibodies"],
      ["tumour markers", "Tumor Markers"],
      ["immunoglobulins", "Immunoglobulins"],
      ["igg subclasses", "IgG Subclasses"],
      ["complement", "Complement"],
      ["lymphocyte subsets", "Lymphocyte Subsets"],
      ["amino acids", "Amino Acids"],
      ["metanephrines", "Metanephrines"],
      ["gut hormones", "Gut Hormones"],
    ],
  ],
  [
    "Other Specimens",
    [
      ["urine 24h", "24-Hour Urine Collections"],
      ["csf", "Cerebrospinal Fluid", "CSF"],
    ],
  ],
];
const panelNames = new Map([
  ["cbc", "fbc"],
  ["complete blood count", "fbc"],
  ["renal", "u&e"],
  ["ue", "u&e"],
  ["u and e", "u&e"],
  ["urea and electrolytes", "u&e"],
  ["ironstudies", "iron studies"],
  ["lfts", "lft"],
  ["tfts", "tft"],
]);
export const panelTitles = new Map();
for (const [, list] of panelGroups)
  for (const [key, title, abbr] of list) {
    panelNames.set(title.toLowerCase(), key);
    panelNames.set(
      title.toLowerCase().replace(/^hem/, "haem").replace("anemia", "anaemia"),
      key,
    );
    panelNames.set(
      key.replace(/haem/g, "hem").replace("anaemia", "anemia"),
      key,
    );
    panelNames.set(key, key);
    panelTitles.set(key, abbr ? title + " (" + abbr + ")" : title);
  }
export const panelKey = (q) => panelNames.get(q);
