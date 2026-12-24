import { mtw } from "./chem.mjs";

export const references = [
  [
    "lab",
    "HbA1c",
    "Glycated hemoglobin · Diagnostic criteria and exclusions",
    "https://www.nice.org.uk/guidance/ph38/chapter/Recommendations",
    "a1c glycated haemoglobin glycated hemoglobin",
  ],
  [
    "lab",
    "INR",
    "Check indication-specific target",
    "https://nww.labmed.heartofengland.nhs.uk/images/files/HAN024__Haem_adult_reference_range.pdf#page=2",
    "international normalised ratio international normalized ratio",
  ],
  [
    "lab",
    "D-dimer",
    "NICE NG158 · Check assay, age and pre-test probability",
    "https://www.nice.org.uk/guidance/ng158",
    "d dimer ddimer",
  ],
  [
    "lab",
    "Troponin T",
    "MTW · Assay and sampling times matter",
    mtw + "#page=6",
    "tnt hs-tnt troponin",
  ],
  [
    "lab",
    "Glucose",
    "Select fasting (FPG) or random (RPG) before comparing",
    mtw,
    "blood sugar",
  ],
  [
    "lab",
    "Cholesterol",
    "Healthy adult lipid guide · NHS London",
    "https://www.myhealthlondon.nhs.uk/resources/understanding-your-blood-fats-cholesterol-and-triglycerides/",
    "lipids ldl hdl triglycerides",
  ],
];
export const contextNotes = {
  HbA1c:
    "For adult type 2 diabetes risk assessment, 42–47 mmol/mol indicates high risk and ≥48 mmol/mol suggests possible diabetes. Confirm in asymptomatic people. Diagnostic cut-offs and treatment targets serve different purposes. Changes in red blood cell turnover can distort results. Pregnancy and suspected type 1 diabetes require different assessment.",
  INR: "Birmingham lists an adult reference interval of 0.8–1.2 outside anticoagulation. A therapeutic target depends on the indication and anticoagulant plan. No single treatment target is applied.",
  "D-dimer":
    "Check the assay, units, age and pre-test probability. A raised result alone does not establish venous thrombosis. This entry does not apply an automatic diagnostic threshold.",
  "Troponin T":
    "Interpret the assay-specific result in context, including symptom timing, ECG and serial measurements. A raised value alone cannot establish the cause of myocardial injury.",
  Glucose:
    "Fasting and random samples use different reference points. Search FPG or RPG for the respective laboratory intervals. These are not diagnostic decisions.",
  Cholesterol:
    "The NHS healthy adult guide uses HDL above 1.0 mmol/L in men and above 1.2 mmol/L in women. The displayed HDL laboratory interval serves a separate purpose. Interpret total cholesterol with the lipid profile and cardiovascular history. A treatment target depends on clinical context and differs from a population reference interval.",
};

import { barnsley, glos } from "./extended.mjs";
const contextual = [
  [
    "PSA",
    "prostate specific antigen",
    "Total PSA thresholds in µg/L. Age 40–49 above 2.5, 50–59 above 3.5, 60–69 above 4.5, 70–79 above 6.5. Outside these age groups use clinical judgment. These thresholds do not diagnose cancer.",
    "https://www.nwlpathology.nhs.uk/test/prostate-specific-antigen-psa-total/",
  ],
  [
    "Serum free light chains",
    "flc sflc kappa lambda",
    "Kappa and lambda respectively in mg/L. With eGFR ≥60 and age under 70, 6.3–39 and 5.9–36.7. At 70 or older, 7–55.8 and 6.4–48. With eGFR 45–59, 7.8–83.6 and 7.3–65.1. For 30–44, 8.8–103.3 and 8.2–73.2. Below 30, 11.7–265.1 and 12.6–150.9. This laboratory uses a ratio of 0.44–2.16 under 70 and 0.46–2.59 from 70.",
    "https://pathology.uhsussex.nhs.uk/pug/?catid=10&id=348%3Afree-light-chains&view=article",
  ],
  [
    "NT-proBNP",
    "ntprobnp nt probnp",
    "NICE NG106 · Suspected chronic heart failure in adults. Below 400 ng/L is less suggestive in an untreated person. The referral bands are 400–2,000 and above 2,000 ng/L. Acute presentations follow a different pathway.",
    "https://www.nice.org.uk/guidance/ng106/chapter/Recommendations",
  ],
  [
    "Faecal calprotectin",
    "fcp fecal calprotectin",
    "Adult primary care pathway in µg/g. Below 100, borderline 100–250, or above 250. Interpret according to the local pathway and clinical features.",
    "https://www.ruh.nhs.uk/pathology/blood_test_info/tubelisting.asp?id=659&search_term=ca",
  ],

  [
    "ESR",
    "erythrocyte sedimentation rate",
    "mm/h. Male 0–50 years 1–7, 50+ 2–10. Female 0–50 years 3–9, 50+ 5–15. Age 50 overlaps in the source. Check the report.",
    glos,
  ],
  [
    "Urine ACR",
    "acr uacr albumin creatinine ratio",
    "Adult CKD albuminuria categories in mg/mmol. A1 below 3, A2 from 3 to 30, A3 above 30. Interpret with eGFR and chronicity.",
    "https://www.nice.org.uk/guidance/ng203/chapter/Recommendations",
  ],
  [
    "Folate",
    "vitamin b9 folic acid",
    "Serum above 5.4 µg/L in this laboratory.",
  ],
  [
    "Vitamin D",
    "vit d 25ohd 25-oh vitamin d",
    "nmol/L. Below 25 significant deficiency. From 25 to below 50 mild deficiency. Above 50 may be adequate. Above 220 high, with increased toxicity risk. Check local interpretation at 50.",
  ],
  [
    "Cortisol",
    "serum cortisol",
    "nmol/L. Morning 140–500, afternoon 85–460, midnight below 100. These are time-specific basal intervals.",
  ],
  [
    "FSH",
    "follicle stimulating hormone",
    "U/L. Male 1.4–18.1. Follicular 2.5–10.2, mid-cycle 3.4–33.4, luteal 1.5–9.1, postmenopause 23–116.3.",
  ],
  [
    "LH",
    "luteinising hormone luteinizing hormone",
    "U/L. Male under 70 years 1.5–9.3, above 70 years 3.1–34.6. Follicular 1.9–12.5, mid-cycle 8.7–76.3, luteal 0.5–16.9, postmenopause 7.9–53.8.",
  ],
  [
    "Estradiol",
    "e2 oestradiol",
    "pmol/L. Adult male below 146. Follicular 72–529, mid-cycle 235–1309, luteal 205–786, postmenopause below 118.",
  ],
  [
    "Progesterone",
    "prog",
    "nmol/L. Male 0.89–3.88. Follicular 0–4.45, luteal 10.6–81.3, mid-luteal 14.1–89.1, postmenopause 0–2.3. Pregnancy by trimester 35.7–286.2, 81.3–284.3, 153.9–1343.6.",
  ],
  [
    "Prolactin",
    "prl",
    "mIU/L. Male 45–375. Female outside pregnancy 59–619, pregnancy 206–4420, postmenopause 38–430.",
  ],
  [
    "Testosterone",
    "total testosterone",
    "nmol/L. Adult male 9.3–32.2, premenopausal female 0.4–2.1. Check the reporting laboratory for other groups.",
  ],
  [
    "SHBG",
    "sex hormone binding globulin",
    "nmol/L. Male under 50 years 14.6–94.6, above 50 years 21.6–113.3. Postmenopausal female 23.2–159.1. Check the reporting laboratory for other groups.",
  ],
  [
    "Insulin",
    "serum insulin",
    "17.8–173 pmol/L. Check sampling conditions and accompanying glucose.",
  ],
  ...Object.entries({
    Carbamazepine: "4–12 mg/L",
    Lithium: "0.4–1.0 mmol/L",
    Phenobarbitone: "10–40 mg/L",
    Phenytoin: "5–20 mg/L",
    Theophylline: "10–20 mg/L",
    Quinine: "3–7 mg/L",
    Lamotrigine: "3–14 mg/L",
    Flecainide: "200–800 µg/L",
    Amiodarone: "0.6–2.5 mg/L",
  }).map(([drug, range]) => [
    drug + " level",
    "tdm drug monitoring " + drug.toLowerCase(),
    "Laboratory listing for " +
      drug +
      " · " +
      range +
      ". Confirm sample timing, indication and the individual target before interpreting. No dose adjustment advice.",
  ]),
];
for (const [name, aliases, body, url = barnsley] of contextual) {
  references.push([
    "lab",
    name,
    name.endsWith(" level")
      ? "Drug monitoring · Check timing"
      : "Context-specific reference",
    url,
    aliases,
  ]);
  contextNotes[name] = body;
}
for (const [name, aliases, body, url] of [
  [
    "Troponin I",
    "tni hs-tni troponin",
    "South West London Pathology lists adult limits below 20 ng/L in men and below 12 ng/L in women. These are local assay limits. Review the local serial testing pathway, symptoms and ECG.",
    "https://www.swlpath.nhs.uk/wp-content/uploads/2026/12/SWLP-handbook-v15-1.pdf#page=55",
  ],
  [
    "Blood ketones",
    "ketones bhb beta hydroxybutyrate",
    "NHS diabetes guidance describes blood ketones below 0.6 mmol/L as normal. A reading over 3 mmol/L may indicate diabetic ketoacidosis and requires emergency assessment. Symptoms may require emergency care even without a ketone reading.",
    "https://www.nhs.uk/conditions/diabetic-ketoacidosis/",
  ],
  [
    "Beta hCG",
    "hcg bhcg beta-hcg β-hcg pregnancy test",
    "Quantitative β-hCG is generally below 5 IU/L outside pregnancy. Between 5 and 25 IU/L early pregnancy is possible. Use the assay-specific repeat testing pathway. A single value cannot determine pregnancy location or viability.",
    "https://www.ruh.nhs.uk/pathology/documents/poct/SOP_Abbot_iSTAT_B_hCG_cartridge_insert.pdf#page=2",
  ],
  [
    "Pleural fluid",
    "pleural effusion lights criteria exudate transudate",
    "In paired samples, a pleural-to-serum protein ratio above 0.5 or LDH ratio above 0.6 supports an exudate. Sussex also lists pleural cholesterol above 1.55 mmol/L for its local method. Check the local laboratory criteria.",
    "https://pathology.uhsussex.nhs.uk/pug/biochemistry-immunology/biochemistry-tests/425-pleural-fluid-biochemistry",
  ],
  [
    "Ascitic fluid",
    "ascites saag",
    "Subtract ascitic albumin from serum albumin in the same units. A gradient above 11 g/L supports portal hypertension in the cited pathway. Evaluate infection separately.",
    "https://www.whittington.nhs.uk/document.ashx?id=6040#page=6",
  ],
  [
    "Synovial fluid",
    "joint aspirate crystals gout pseudogout",
    "Polarised microscopy can identify urate or calcium pyrophosphate crystals. Blood contamination or clotting may invalidate a cell count. Consider microbiological assessment separately.",
    "https://www.torbayandsouthdevon.nhs.uk/uploads/microbiology-user-manual.pdf#page=47",
  ],
  [
    "Digoxin level",
    "digoxin tdm",
    "MTW lists 0.5–2.0 µg/L. Verify timing, indication, renal function and clinical findings. This laboratory listing is insufficient for excluding toxicity or deciding a dose.",
    mtw,
  ],
  [
    "Valproate level",
    "valproate sodium valproate tdm",
    "SWLP describes a morning pre-dose sample for adherence assessment and does not specify a universal therapeutic interval.",
    "https://www.swlpath.nhs.uk/wp-content/uploads/2026/12/SWLP-handbook-v15-1.pdf#page=55",
  ],
]) {
  references.push(["lab", name, "Context-specific reference", url, aliases]);
  contextNotes[name] = body;
}
const oxford =
  "https://www.ouh.nhs.uk/media/22pfm4ac/biochemistry-reference-ranges.pdf";
for (const [name, aliases, body, url = oxford] of [
  [
    "Active B12",
    "holotranscobalamin holo-tc",
    "Oxford active B12 in pmol/L. Below 27 indicates deficiency, 27–44 suggests likely deficiency, 45–72 cannot exclude deficiency, and above 72 suggests sufficiency. Total B12 uses different intervals.",
  ],
  [
    "Cystatin C",
    "cysc cystatin-c",
    "Oxford serum intervals in mg/L. Age 19–49 male 0.31–0.79, female 0.40–0.99. Over 49 both 0.41–0.99. From 2–18 years both 0.62–1.11. Use infant-specific ranges below age 2.",
  ],
  [
    "Faecal elastase",
    "stool elastase pancreatic elastase fe-1",
    "Oxford uses a formed stool sample. Over 200 µg/g is the reference. Below 200 suggests impaired exocrine function, with values below 100 in the severe range.",
  ],
  [
    "FIT",
    "faecal immunochemical test occult blood",
    "Oxford reports a positive faecal immunochemical test at ≥10 µg Hb/g and negative below 10 in this pathway. Screening programmes may use different thresholds.",
  ],
  [
    "eGFR",
    "gfr renal function ckd",
    "Adult GFR categories in mL/min/1.73 m². G1 ≥90, G2 60–89, G3a 45–59, G3b 30–44, G4 15–29, G5 below 15. Consider ACR and persistence. G1 and G2 alone do not establish CKD.",
    "https://www.nice.org.uk/guidance/ng203/chapter/Recommendations",
  ],
  [
    "C-peptide",
    "c peptide cpeptide",
    "Sampling conditions matter. Oxford identifies fasting values below 80 pmol/L or stimulated values below 200 pmol/L as suggestive of absolute insulin deficiency. Review concurrent glucose and renal function.",
  ],
]) {
  references.push(["lab", name, "Context-specific reference", url, aliases]);
  contextNotes[name] = body;
}
const investigations = {
  g3: "https://www.nwlpathology.nhs.uk/test/anti-millerian-hormone-amh/",
  g4: "https://www.worcsacute.nhs.uk/pathology-tests-a-to-z/17-hydroxy-progesterone/",
  g6: "https://www.southtees.nhs.uk/services/pathology/tests/aldosterone/",
  g7: "https://www.ouh.nhs.uk/microbiology/a-z/antibiotic-and-antifungal-assays/",
  g8: "https://laboratories.newcastle-hospitals.nhs.uk/test-directory/paracetamol-serum/",
  g10: "https://www.leedsth.nhs.uk/wp-content/uploads/2026/04/Microbiology-User-Manual-v6.1-final.pdf#page=19",
  g12: "https://www.uhnm.nhs.uk/hospitals-and-services/pathology/tests/sickle-solubility-test/",
};
for (const [name, aliases, body, url] of [
  [
    "Urine microscopy",
    "urine wbc urine rbc pyuria haematuria hematuria",
    "Leeds reports urinary red and white cell counts numerically. Red cells have no universal normal range there. Consider collection, symptoms and culture. Do not apply blood count intervals.",
    investigations.g10,
  ],
  [
    "Anti-Müllerian hormone",
    "amh anti mullerian hormone ovarian reserve",
    "Ovarian reserve results depend on age, assay and the reason for testing. Review with the antral follicle count and fertility assessment.",
    investigations.g3,
  ],
  [
    "17-hydroxyprogesterone",
    "17ohp 17-ohp",
    "Worcestershire intervals in nmol/L. Adult male 1.2–5.0. Adult female follicular 0.6–4.0 or luteal 1.0–6.0. Tanner stage 1 below 5. Neonates older than 48 hours below 8. Sampling time and steroid exposure matter.",
    investigations.g4,
  ],
  [
    "Aldosterone and renin",
    "arr aldosterone renin hyperaldosteronism",
    "The ratio of aldosterone to renin is a screening investigation for primary aldosteronism. Review both concentrations and the laboratory method, units and sampling conditions before interpreting the ratio.",
    investigations.g6,
  ],
  [
    "Morning cortisol assessment",
    "9am cortisol adrenal insufficiency",
    "NICE NG243 · Suspected adrenal insufficiency in adults using a modern immunoassay at 8–9 am. Below 150 nmol/L suggests possible insufficiency, 150–300 is uncertain and above 300 makes it very unlikely. Check local assay guidance, steroids and oestrogen exposure. Excludes acute crisis assessment.",
    "https://www.nice.org.uk/guidance/ng243/chapter/Recommendations",
  ],
  [
    "Paracetamol level",
    "acetaminophen level paracetamol overdose",
    "Suspected overdose requires immediate clinical assessment. The timed serum measurement after a single known ingestion is taken at least four hours afterwards. Do not wait for sampling to seek care. No risk classification is provided.",
    investigations.g8,
  ],
  ...["Gentamicin", "Amikacin", "Vancomycin"].map((name) => [
    name + " level",
    "tdm " + name.toLowerCase(),
    "Interpret the concentration with the local drug protocol. Verify the regimen, last dose time and collection time, including whether a trough, peak or timed sample was requested.",
    investigations.g7,
  ]),
]) {
  references.push(["lab", name, "Context-specific reference", url, aliases]);
  contextNotes[name] = body;
}
