# Bambu Lab Controller Changelog

## [Multi-Printer Support and Status Widget] - {PR_MERGE_DATE}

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
