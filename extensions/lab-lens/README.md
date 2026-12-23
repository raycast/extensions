# Lab Results

Look up UK laboratory reference intervals and compare fictional results directly in Raycast for macOS. The extension works offline and has two commands, **Search Lab Results** and **Clinical Calculators**.

**Educational preview.** The catalogue has not had independent clinical review. Do not use for patient care, triage, diagnosis or treatment. Use fictional examples only.

## Getting started

Open **Search Lab Results** in Raycast. Try `hb=100 mcv=80`, `crp <5` or `na 140`. Set a hotkey or alias for quick access. Add **Adult Lab Ranges** from Manage Widgets. It opens with **Full Blood Count** by default. Choose a renal, liver, thyroid or custom panel in Widget Settings.

For local development, run `npm ci` and `npm run dev`.

## Custom widget

In **Adult Lab Ranges → Widget Settings**, set **Visible tests** to **Custom**. On the widget, select **Add tests** or **Edit custom tests**, then enter a comma-separated list such as `Hb, potassium, CRP, TSH`. Press Return to save. You can also mix panels and individual tests, for example `FBC, ferritin, B12`.

Select **Next page** on longer lists. The widget keeps your order, removes duplicates and shows separate male and female intervals where applicable. Select a row to open the test. Context-specific and qualitative tests open their reference notes. If you see “Check item 3”, edit the third entry. Enter test names only, never patient details or measured values. Switching to a preset leaves your custom list saved.

## Quick input

Both commands accept an optional query from Root Search. Select a command, enter a fictional example in the field and press Return. Leave the field empty to browse. Use Configure Command in Raycast to set your own aliases, for example `lab` and `calc`, or assign global hotkeys. Aliases followed by a space focus the input field. Do not enter real patient information, including in Root Search, clipboard actions or links.

## Clinical Calculators

Search the 26 study calculators by name, open a form or enter a complete example. Press Return on a completed calculation to see the inputs, method, limitations and source. Favorites are separate for each command.

| Example | Inputs |
| --- | --- |
| `bmi 80kg 180cm` | Weight and height |
| `map 120/80` | Systolic and diastolic pressure in mmHg |
| `egfr 60 m 90` | Age in years, equation sex, creatinine in µmol/L |
| `egfr2021 60 f 80` | Explicit equation selection |
| `wells pe` | Open the criteria form |

The creatinine eGFR preference defaults to CKD-EPI 2009 without an ethnicity adjustment. Select 2021 in the command preferences or specify an equation in your query. Review all inputs and assumptions. These scores are for adult study examples only.

## Laboratory references

Browse by clinical group, starting with Full Blood Count, Urea & Electrolytes and Liver Function Tests. Type `panels` for the panel index, or search for a full panel name or abbreviation. Entered batches retain their original order.

The local study catalogue contains 210 adult comparisons, 55 context-specific entries and 41 qualitative tests. Paediatric tables contain 536 rows covering 97 tests. Pregnancy references contain 109 rows covering 39 tests. These counts include different specimens and assay methods. Pregnancy data include historical teaching tables and anaemia thresholds. Specialist coverage is incomplete and source intervals vary.

- Type **qualitative**, **critical**, **panels**, **child** or **pregnancy** to browse. Try **fbc 5y**, **lipids**, **amino acids** or **csf**.
- Test name, sex and value can be entered in any order. **hb m 100**, **hb 100 m** and **100 m hb** give the same comparison. Keep a multiword test name together. A bare number is a result. Use y, mo, wk or d for ages and t1, t2 or t3 for trimesters. The letter m alone means male.
- **hb 5y 110** filters by age and compares only when a single numerical interval applies. Ambiguous cutoffs show multiple bands. Age is approximate without exact collection and birth dates. Do not rely on neonatal or age-boundary comparisons. **tsh t2** filters by trimester. Pregnancy information is reference only.
- The default unit is shown on the result. Examples of explicit conversions include **hb 10 g/dL**, **cr 1 mg/dL**, **fpg 90 mg/dL** and **hct 42%**. The displayed comparison uses the source unit. Check sample type, fasting status and method. Laboratory intervals differ from diagnostic thresholds and treatment targets.

Press Return on an adult result to see the source, any applicable notification limits and exceptions. Use ⌘C to copy an individual standard adult reference.

### Comparing several results

An equals sign is optional. Try **hb=100**, **hb m = 100** or **hb=100 mcv=80**. Use **hb 100 mcv 80** or **hb 10 g/dL, mcv 80, na 139**. Enter each test before its value and any unit. Use a decimal point. Up to 50 entries are supported. A shared sex or age applies to every result in the set, so enter one person at a time. Without sex, both applicable adult intervals appear. Each test is compared separately. This feature never infers a diagnosis from the combination. Copy All Results explicitly places the displayed comparisons on the clipboard.

### Qualitative and specialist results

Try **ana positive**, **hcv rna not detected**, **igra indeterminate**, **urine culture mixed growth** and **hepatitis b**. Select the exact marker or assay. Indeterminate entries use a general unresolved-result explanation when an assay-specific interpretation is unavailable. Some tests support both numeric and qualitative input. Use **qualitative ttg** to browse all three explanations. Use **pt 5y**, **hcg 6wk**, **neut pregnancy 28wk** or **ogtt pregnancy** to see contextual tables. Exact-age reference points are display only. Pregnancy sources include research cohorts and local guidance. They are labelled separately and do not give automated high or low flags.

### Adult ages and inequalities

Try **hb 100 mcv 80 female 32y**, **esr m 65y 9**, **lh 72y m 10**, **shbg 55y m 30** or **psa 64y 4**. Use completed years (18–120 supported for adult input). Most entries use a general adult interval. ESR, male LH and male SHBG select age bands where unambiguous. PSA uses age-specific decision thresholds, not a normal range. Verify clinical context and assay. No sex, reproductive stage or exact boundary is inferred when additional context is necessary.

Try **crp <5**, **mcv >100**, **hb ≤75 g/L** or **k >=6.5**. Use <, >, ≤, ≥, <= or >= before the number. Comparisons preserve the bound through conversion. An interval comparison is indeterminate if the bound permits several categories. A bound overlapping a notification limit retains the ordinary comparison and includes an uncertainty note. Critical flags require the entire reported interval to meet the numerical limit.

### Reporting thresholds

Use **critical** to browse, **critical hb 74** or **critical na 125** to compare one adult result, and **critical child** or **critical pregnancy** for reference-only specialist limits. There are 23 adult test entries and 10 specialist rules. These are selected examples from South Tees haematology and North West London Pathology daytime chemistry. Each is a local communication policy with exceptions. Check the original report, local policy and clinical context. An unmatched cutoff never establishes safety. By default single and batch results show red Critical high or Critical low for numerical matches to South Tees new findings or NWL daytime chemistry v2.9 (November 2026), independent of the laboratory supplying the ordinary range. Preferences → Adult notification examples allows either source alone or Off. Assume adult non-antenatal community samples, first findings, no known diabetes or dialysis and valid specimens for these examples. Lab Results cannot verify those assumptions. Inspect the reference for exceptions. Other hospitals, inpatients and out-of-hours policies can differ. Paediatric and pregnancy limits remain reference only. No emergency alerting or clinical triage is performed.

## Privacy

The commands and widget make no external requests. Favorites store test identifiers and titles locally. Copy actions send the selected text to the system clipboard.

## Attribution

Contains public sector information licensed under the Open Government Licence v3.0. Third-party material retains its original terms.
