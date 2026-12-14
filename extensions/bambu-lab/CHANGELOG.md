# Bambu Lab Controller Changelog

## [Bambu Cloud Connection] - {PR_MERGE_DATE}

- Add printers through **Bambu Cloud** with **Add Cloud Printer**, so a printer does not need **LAN Mode Only**. Sign in with your Bambu Lab account email and password, or with a code that Bambu emails you, then pick the printer from your account.
- Sign in to more than one Bambu Lab account and add printers from each.
- Move a printer between LAN and Bambu Cloud from **Edit Printer** without losing its widget selection.
- Cloud printers show status, temperatures, print progress, and AMS colors in **Manage Printer** and in all widgets.
- Cloud printers offer only the light control, because current firmware rejects other commands from third-party apps through the cloud. **Print File** lists LAN printers only.

## [Printer Widget Improvements] - 2026-12-13

- Match the status text color to the printer icon in both **Printer Status** and **Single Printer** widgets.
- Show nozzle and bed temperatures with separate icons and tooltips in both widgets.
- Display AMS filament colors in a compact 2×2 grid on single-printer widgets. Empty slots appear as hollow circles. Hover over the grid to see slot numbers and materials.

## [Multi-Printer Support and Status Widget] - 2026-12-11

- Add, edit, and remove printers from the shared list in **Manage Printer** and **Print File**. Each printer has its own connection settings and AMS default.
- Existing single-printer configurations appear in the list as **Bambu Lab Printer**.
- Add **Bambu Lab Printer Status** from **Manage Widgets** in Raycast 2.16 or later. See status, print progress, time remaining, and nozzle and bed temperatures for up to 12 printers. Select a printer to open its controls.
- Add up to four single-printer cards and choose a printer for each. Configure the metrics on each card, with job name and layer count available on the single-printer cards.
- Show AMS filament colors on single-printer widgets while the printer is idle.
- Open AMS slots directly from **Manage Printer**. See the light state in the list and use the action menu for print, light, and preheat controls.

## [Initial Release] - 2026-02-24

🎉 **First public release!**

- **Manage Printer:** Monitor real-time status (temperatures, progress, layers), control chamber light, and manage print jobs (Pause/Resume/Stop).
- **Print Files:** Browse SD card files via FTP, sort by type/date, and upload `.3mf`/`.gcode` files from your computer.
- **AMS Support:** View filament slots, colors, and remaining levels.
- **Smart Control:** Option to force enable/disable AMS before starting a print.
