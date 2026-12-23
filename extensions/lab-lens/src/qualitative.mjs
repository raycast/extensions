const urls = {
  s5: "https://www.cdc.gov/hepatitis-b/hcp/diagnosis-testing/",
  s6: "https://www.cdc.gov/hepatitis-c/hcp/diagnosis-testing/",
  s7: "https://www.cdc.gov/tb/hcp/testing-diagnosis/interferon-gamma-release-assay.html",
  s8: "https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/tests-and-investigations/antinuclear-antibody-ANA/",
  a4: "https://pathology.royalcornwallhospitals.nhs.uk/viewTest.php?ID=517",
  a5: "https://www.gov.uk/government/publications/urinary-tract-infection-diagnosis/diagnosis-of-urinary-tract-infections-quick-reference-tools-for-primary-care",
  a6: "https://www.cdc.gov/hiv/testing/",
  a7: "https://www.cdc.gov/std/treatment-guidelines/syphilis.htm",
  c2: "https://pathology.uhsussex.nhs.uk/pug/biochemistry-immunology/immunology-tests/568-anca-2",
  c3: "https://www.leedsth.nhs.uk/services/pathology/tests/lupus-anticoagulant/",
  c4: "https://www.ouh.nhs.uk/microbiology/a-z/helicobacter-pylori/",
  c5: "https://www.ouh.nhs.uk/microbiology/a-z/c-difficile/",
  c6: "https://www.eselpathology.nhs.uk/microbiology/",
  c7: "https://www.cht.nhs.uk/fileadmin/site_setup/contentUploads/Services/Clinical/Pathology/PATHOLOGY_USER_HANDBOOK.pdf#page=337",
  c8: "https://www.gwh.nhs.uk/media/13yh2suu/mic-p-006-12-9-microbiology-service-user-handbook.pdf#page=40",
  c12: "https://www.ouh.nhs.uk/immunology/diagnostic-tests/tests-catalogue/anti-phospholipid-antibodies/",
  c13: "https://www.easternpathologyalliance.nhs.uk/tests/24h-urinary-metadrenalines-metanephrines/",
  d1: "https://www.nwlpathology.nhs.uk/test/hla-b27-typing-b27/",
  d2: "https://www.nhs.uk/pregnancy/trying-for-a-baby/doing-a-pregnancy-test/",
  d3: "https://www.ouh.nhs.uk/immunology/diagnostic-tests/tests-catalogue/serum-electrophoresis/",
  d4: "https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/tests-and-investigations/intrinsic-factor-antibodies/",
  d5: "https://www.nwlpathology.nhs.uk/test/gad-glutamic-acid-decarboxylase-antibodies/",
  d6: "https://www.cht.nhs.uk/fileadmin/site_setup/contentUploads/Services/Clinical/Pathology/PATHOLOGY_USER_HANDBOOK.pdf#page=698",
  d7: "https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/tests-and-investigations/rubella-igg-antibodies/",
  d8: "https://laboratories.newcastle-hospitals.nhs.uk/test-directory/acetylcholine-receptor-antibodies/",
  ttg: "https://pathology.uhsussex.nhs.uk/pug/biochemistry-immunology/immunology-tests/572-ttg-antibody",
};

Object.assign(urls, {
  q0: "https://www.cdc.gov/std/treatment-guidelines/chlamydia.htm",
  q1: "https://www.cdc.gov/std/treatment-guidelines/gonorrhea-adults.htm",
  q2: "https://www.cdc.gov/covid/testing/",
  q3: "https://www.cdc.gov/flu/hcp/testing-methods/molecular-assays.html",
  q4: "https://doclibrary-rcht.cornwall.nhs.uk/GET/d10153474#page=13",
  q5: "https://www.ouh.nhs.uk/immunology/diagnostic-tests/tests-catalogue/dna-antibodies/",
  q6: "https://www.nwlpathology.nhs.uk/test/ena-extractable-nuclear-antigen-antibodies/",
  q7: "https://www.nwlpathology.nhs.uk/test/cyclic-citrullinated-peptide-ccp-antibodies/",
  q8: "https://rms.cornwall.nhs.uk/primary_care_clinical_referral_criteria/primary_care_clinical_referral_criteria/rheumatology/guide_to_blood_tests_in_rheumatology",
  q9: "https://www.cht.nhs.uk/fileadmin/site_setup/contentUploads/Services/Clinical/Pathology/PATHOLOGY_USER_HANDBOOK.pdf#page=294",
  q10: "https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/tests-and-investigations/autoimmune-profile-aip/",
  q11: "https://www.ouh.nhs.uk/immunology/diagnostic-tests/tests-catalogue/thyroid-antibodies/",
});
urls.sickle =
  "https://www.uhnm.nhs.uk/hospitals-and-services/pathology/tests/sickle-solubility-test/";
const topics = [
  [
    "Sickle solubility screen",
    "sickle screen|sickledex|sickle cell screen",
    "sickle",
    "A reactive screen cannot distinguish sickle trait from sickle cell disease. Review confirmatory haemoglobin analysis.",
    "No sickling haemoglobin detected by this screen. Check test limitations and any recent transfusion.",
  ],
  [
    "Chlamydia NAAT",
    "chlamydia|ct naat",
    "q0",
    "Chlamydial nucleic acid detected at the sampled site. Recent treatment can affect interpretation.",
    "No target detected in this specimen. Review timing and whether all exposed sites were sampled.",
  ],
  [
    "Gonorrhoea NAAT",
    "gonorrhea|gonorrhoea|ng naat",
    "q1",
    "Gonococcal nucleic acid detected. A molecular result does not determine antimicrobial susceptibility.",
    "No target detected at the sampled site. Other anatomical sites may require separate testing.",
  ],
  [
    "SARS-CoV-2 PCR",
    "covid pcr|covid-19 pcr|covid",
    "q2",
    "Viral RNA detected. A PCR can stay positive after recovery.",
    "Viral RNA was not detected. An early test can miss infection.",
  ],
  [
    "Influenza PCR",
    "flu pcr|influenza a pcr|influenza b pcr",
    "q3",
    "Influenza genetic material detected. Check the reported type.",
    "No influenza target detected in the specimen. Timing, collection quality and sampling site matter.",
  ],
  [
    "Stool bacterial culture",
    "stool culture|faecal culture",
    "q9",
    "Review the organism reported and symptoms. Culture panels vary by laboratory.",
    "No target pathogen isolated. Other infections and organisms outside the panel remain possible.",
  ],
  [
    "Anti-dsDNA",
    "dsdna|anti dsdna|dna antibodies",
    "q5",
    "Supports lupus in a compatible clinical setting. Interpret with the method, ANA and other findings.",
    "A negative anti-dsDNA alone does not exclude lupus.",
  ],
  [
    "ENA screen",
    "ena|extractable nuclear antigens",
    "q6",
    "Review the individual antibody specificities. Clinical significance varies between targets.",
    "No antibodies detected against the antigens included in this panel.",
  ],
  [
    "Anti-CCP",
    "ccp|anti ccp",
    "q7",
    "Supports rheumatoid arthritis with appropriate clinical findings. Other conditions can produce a positive result.",
    "A negative result does not exclude rheumatoid arthritis.",
  ],
  [
    "Rheumatoid factor",
    "rf",
    "q7",
    "May support rheumatoid arthritis with synovitis. Positivity is not specific for this condition.",
    "Seronegative rheumatoid arthritis remains possible.",
  ],
  [
    "Thyroid peroxidase antibody",
    "tpo|anti-tpo|tpoab",
    "q11",
    "Supports thyroid autoimmunity. Review TSH and free T4 to assess thyroid function.",
    "No detectable antibody by this assay. Review thyroid function separately.",
  ],

  [
    "HBsAg",
    "hepatitis b surface antigen|hbs ag",
    "s5",
    "A confirmed reactive surface antigen supports current hepatitis B. Check other markers and recent vaccination.",
    "No surface antigen detected. Immunity and previous infection require other HBV markers.",
  ],
  [
    "Anti-HBs",
    "hepatitis b surface antibody|hbsab|anti hbs",
    "s5",
    "Surface antibody may reflect vaccination or resolved infection. Review total anti-HBc and vaccination history.",
    "Surface antibody is undetectable. Interpret with vaccination history and other HBV markers.",
  ],
  [
    "Total anti-HBc",
    "anti hbc|anti-hbc|hbcab|hepatitis b core antibody",
    "s5",
    "Suggests prior or current exposure. Vaccination alone does not produce core antibody. Isolated results have several explanations.",
    "No core antibody detected. Review HBsAg, anti-HBs and timing.",
  ],
  [
    "Hepatitis C antibody",
    "hcv ab|anti-hcv|hcv antibody",
    "s6",
    "May reflect past or current infection or a false reactive test. HCV RNA determines whether virus is detectable.",
    "No antibody detected. Recent exposure or impaired immunity can require RNA testing.",
  ],
  [
    "HCV RNA",
    "hepatitis c rna|hcv pcr",
    "s6",
    "Detectable RNA indicates current infection. Follow the confirmatory pathway.",
    "Undetectable RNA usually means no current infection. Review recent exposures and specimen quality.",
  ],
  [
    "HIV screening",
    "hiv|hiv ag ab|hiv screen",
    "a6",
    "A reactive screen needs confirmatory testing before diagnosis.",
    "Consider test type, window period and any exposure since testing.",
  ],
  [
    "TB interferon gamma assay",
    "igra|quantiferon|t-spot|tb blood test",
    "s7",
    "Suggests TB infection. Additional assessment distinguishes active disease from latent infection.",
    "Infection is less likely. Recent exposure, symptoms and immunosuppression can limit reassurance.",
    "Indeterminate, borderline or invalid results give no useful answer about TB infection. Review the laboratory comment and consider repeat or alternative testing.",
  ],
  [
    "Syphilis treponemal screen",
    "syphilis|treponemal antibody|tppa",
    "a7",
    "Can persist after previous treatment. Interpret with a quantitative non-treponemal test and history.",
    "Early infection can be missed. Check exposure timing and the local algorithm.",
  ],
  [
    "Syphilis RPR",
    "rpr|rapid plasma reagin",
    "a7",
    "A reactive result requires treponemal correlation. Compare titres using the same method.",
    "A nonreactive RPR alone cannot exclude infection, especially with a reactive treponemal screen.",
  ],
  [
    "EBV VCA IgM",
    "ebv igm|vca igm",
    "a4",
    "May indicate recent infection. Compare VCA IgG and EBNA IgG.",
    "Review the other EBV antibodies and illness timing before excluding recent infection.",
  ],
  [
    "EBV VCA IgG",
    "ebv igg|vca igg",
    "a4",
    "Suggests previous exposure. Use IgM and EBNA to assess timing.",
    "No VCA IgG detected. Early infection remains possible.",
  ],
  [
    "EBV EBNA IgG",
    "ebna|ebna igg",
    "a4",
    "With VCA IgG this supports past infection.",
    "Can occur early in infection or without prior exposure. Check the VCA pattern.",
  ],
  [
    "Varicella IgG",
    "vzv igg|varicella zoster igg",
    "d6",
    "Supports previous exposure or immunity. This does not diagnose active chickenpox.",
    "No serological evidence of immunity on this assay. Check vaccination and exposure history.",
  ],
  [
    "Rubella IgG",
    "rubella antibody",
    "d7",
    "Supports immunity according to the assay threshold. This does not date infection.",
    "No detectable IgG. Review vaccination history and pregnancy-specific advice.",
  ],
  [
    "Group B streptococcus screen",
    "gbs|group b strep",
    "c7",
    "Group B streptococci were identified. Screening detects carriage and informs maternity care.",
    "No group B streptococci isolated from this sample. Carriage can vary with time.",
  ],
  [
    "H. pylori stool antigen",
    "h pylori|h pylori stool|hp stool antigen|helicobacter pylori",
    "c4",
    "Supports current H. pylori infection.",
    "No stool antigen detected. Recent acid suppression or antibiotics may affect sensitivity.",
  ],
  [
    "C. difficile toxin",
    "c diff toxin|cdiff toxin|c difficile toxin",
    "c5",
    "Free toxin detected. Interpret with diarrhoea and the laboratory testing algorithm.",
    "No toxin detected in this sample. Check the organism screen and laboratory interpretation.",
  ],
  [
    "Urine nitrite",
    "nitrite|nitrites",
    "a5",
    "In symptomatic women under 65 within the UKHSA pathway, positive nitrite supports UTI.",
    "Negative nitrite alone cannot exclude UTI. Consider leukocytes, blood and symptoms.",
  ],
  [
    "Urine leukocyte esterase",
    "leukocyte esterase|leucocyte esterase|urine leukocytes",
    "a5",
    "Supports urinary inflammation. With negative nitrite alone, infection and other causes remain possible.",
    "Check nitrite, blood and symptoms. The UKHSA dipstick pathway has population exclusions.",
  ],
  [
    "Urine culture",
    "msu culture|urine mcs",
    "c6",
    "Growth requires interpretation with collection method, organism, count and symptoms. Catheters commonly become colonised.",
    "No significant growth reported. Review sample quality and any previous antibiotics.",
    "Mixed growth can reflect collection contamination. Interpret catheter specimens separately and review the laboratory comment.",
  ],
  [
    "Blood culture",
    "blood cultures|bcx",
    "c8",
    "Review organism, number of positive sets and clinical context promptly. Contamination is possible.",
    "No growth reported. Check final incubation status and preceding antimicrobial exposure.",
  ],
  [
    "Antinuclear antibodies",
    "ana|antinuclear antibody",
    "s8",
    "A positive ANA alone does not diagnose autoimmune disease. Review titre, pattern, symptoms and specific antibodies.",
    "No ANA detected by this assay. Interpret alongside the clinical picture.",
  ],
  [
    "ANCA",
    "anca screen|anti neutrophil cytoplasmic antibody",
    "c2",
    "Review PR3, MPO and the clinical findings. ANCA can also occur outside vasculitis.",
    "A negative assay does not exclude all forms of vasculitis.",
  ],
  [
    "Lupus anticoagulant",
    "lupus anticoagulant screen|drvvt interpretation",
    "c3",
    "Consider drug interference and confirmation of persistence after at least 12 weeks. A single result cannot establish APS.",
    "No lupus anticoagulant demonstrated under the test conditions. Check anticoagulant interference.",
  ],
  [
    "HLA-B27",
    "hla b27|hlab27",
    "d1",
    "A susceptibility marker. Positivity alone does not establish spondyloarthritis.",
    "Absence of this marker does not exclude spondyloarthritis.",
  ],
  [
    "IgA tissue transglutaminase",
    "ttg|ttg iga|coeliac screen|anti ttg",
    "ttg",
    "Supports possible coeliac disease. Check the local endomysial antibody pathway.",
    "Check total IgA and gluten intake. Negative serology cannot completely exclude disease.",
    "An equivocal result is unresolved. Sussex uses IgA endomysial antibody testing for clarification.",
  ],
  [
    "Intrinsic factor antibodies",
    "ifab|intrinsic factor antibody",
    "d4",
    "Supports autoimmune impairment of B12 absorption in a compatible setting.",
    "A negative test does not rule out autoimmune gastritis.",
  ],
  [
    "GAD antibodies",
    "gad|gad65|anti gad",
    "d5",
    "May support islet autoimmunity in the appropriate clinical setting. Review other islet antibodies.",
    "No GAD antibodies detected. This alone cannot exclude autoimmune diabetes.",
  ],
  [
    "Acetylcholine receptor antibody",
    "achr|achr antibody",
    "d8",
    "Supports myasthenia gravis with compatible clinical findings.",
    "Some patients with myasthenia have no detectable AChR antibodies.",
  ],
  [
    "Urine pregnancy test",
    "urine hcg|upt|pregnancy test",
    "d2",
    "Urinary hCG was detected. A urine test cannot determine pregnancy location or viability.",
    "Testing too early can give a negative result. Review timing and instructions.",
  ],
];
export const qualitative = topics.map(
  ([name, aliases, ref, positive, negative, indeterminate]) => ({
    name,
    keys: [name.toLowerCase(), ...aliases.split("|")],
    url: urls[ref],
    positive,
    negative,
    indeterminate:
      indeterminate ||
      "The assay has not resolved this result. Check the report for the specific reason, timing and confirmatory pathway. Do not treat it as positive or negative.",
  }),
);
const states = {
  positive: "positive",
  pos: "positive",
  "+": "positive",
  reactive: "positive",
  detected: "positive",
  negative: "negative",
  neg: "negative",
  "-": "negative",
  nonreactive: "negative",
  "non-reactive": "negative",
  "non reactive": "negative",
  "not detected": "negative",
  equivocal: "indeterminate",
  indeterminate: "indeterminate",
  borderline: "indeterminate",
  inconclusive: "indeterminate",
};
export function resolveQual(q) {
  q = q.trim().toLowerCase().replace(/\s+/g, " ");
  const item = qualitative.find((x) => x.keys.includes(q));
  if (item) return { item };
  for (const [phrase, state] of Object.entries(states).sort(
    ([a], [b]) => b.length - a.length,
  )) {
    const k = q.endsWith(" " + phrase)
      ? q.slice(0, -phrase.length - 1)
      : q.startsWith(phrase + " ")
        ? q.slice(phrase.length + 1)
        : null;
    const match = k && qualitative.find((x) => x.keys.includes(k));
    if (match) return { item: match, state };
  }
  for (const item of qualitative.filter((x) => x.name.endsWith("culture"))) {
    if (item.keys.some((k) => q === k + " no growth"))
      return { item, state: "negative" };
    if (
      item.name === "Urine culture" &&
      item.keys.some((k) => q === k + " mixed growth")
    )
      return { item, state: "indeterminate" };
  }
}
