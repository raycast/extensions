# WIMSTA Body Calculators

Seven body calculators for Raycast that give an **honest range** instead of one number. Each result shows every published formula behind it, so you can see how far the formulas disagree.

| Command | What you get |
|---|---|
| BMI Calculator | Classic (Quetelet) and Trefethen's new BMI, WHO band |
| Body Fat Calculator | US Navy, Deurenberg, CUN-BAE, RFM, Covert Bailey: whichever your measurements allow |
| TDEE Calculator | Daily calories and BMR from Mifflin-St Jeor, Harris-Benedict (1919, 1984), WHO/FAO, and Katch-McArdle if you know your body fat |
| Ideal Weight Calculator | Seven formulas (Devine, Robinson, Miller, Peterson, Hamwi, Lorentz, Broca) next to the healthy-BMI range |
| Protein Calculator | RDA, active-adult and muscle-preservation bands, optionally from lean mass |
| Water Intake Calculator | EFSA, IOM/FNB, WHO and sports-medicine guidance, with adjustments |
| Max Heart Rate Calculator | Nine formulas (Tanaka, Gulati, Fox, Nes…) and training zones |

## Units

Metric by default. Switch to imperial (lb, in) in the extension preferences.

## Data and privacy

Results come from the free, open [WIMSTA Calculation API](https://wimsta.com/tools/#calculation-api): no account and no API key. Your measurements are sent only as query parameters of that request and are not stored by the extension. Your last inputs (including dropdowns and checkboxes) are remembered locally in Raycast, separately for metric and imperial, so switching units never reinterprets a saved value.

Formulas and sources: [WIMSTA Formula Registry](https://wimsta.com/registry/) (CC BY 4.0).

Estimates for general information, not medical advice.
