# 🖨️ Your Bambu Lab Printer, at Your Fingertips

**Bambu Lab Controller** brings your 3D printer directly into Raycast. Manage your prints, control temperatures, and handle files instantly without breaking your workflow.

## ✨ Why this extension?

- **Zero Friction:** Check your print status in milliseconds. No need to wait for Bambu Studio to load.
- **Workflow Booster:** Send files from your computer and start printing without touching the SD card.
- **Privacy First:** Works exclusively via **LAN Mode**. Your data stays on your local network.
- **Universal Control:** Manage your printer without leaving your keyboard.

## ⚡️ What can it do?

### 🕹️ Total Control Center
Manage your machine remotely:
- **Live Status:** Real-time nozzle/bed temps, progress percentage, and time remaining.
- **Smart Actions:**
  - ⏯️ **State:** Pause, Resume, or Stop a print instantly.
  - 💡 **Light:** Toggle the chamber light (perfect for checking the webcam).
  - 🔥 **Preheat:** Quick presets for PLA & PETG to get ready faster.

### 📂 File Management (Wireless)
Stop running back and forth with the SD card:
- **SD Card Explorer:** View all your printable files, sorted by newest projects first.
- **Smart Filter:** Automatically prioritizes `.3mf` projects and hides system junk files.
- **Direct Upload:** Upload `.3mf` or `.gcode` files from your computer directly to the printer via FTP.
- **Start Print:** Launch a job with a simple keystroke.

### 🎨 AMS & Materials
- **Filament Tracker:** See exactly what colors and materials are loaded in your AMS.
- **Custom Overrides:** Decide to **Enable** or **Disable** AMS usage for each specific print (via `Cmd+K` actions).

## ⚙️ Configuration

Enable **LAN Mode Only** on each printer. Open **Manage Printer** or **Print File** in Raycast and choose **Add Printer**. Enter a name, the local IP address, the access code shown on the printer, and its serial number. You can set a default AMS option for each printer.

Both commands share the same printer list. **Manage Printer** previews each printer's status, temperatures, light state, and AMS filament colors. Select a printer to open its AMS slot list. Use `Cmd+K` for printer controls, including Pause, Resume, Stop, Light, and Preheat, or to add, edit, or remove a printer.

If you configured a printer in an earlier version, it appears in the list as **Bambu Lab Printer**. Use **Edit Printer** to rename it or update its settings.

## Printer Status Widgets

![Raycast showing the printer overview and two single-printer widgets](docs/printer-widgets.png)

In Raycast 2.16 or later, open **Manage Widgets** to add a printer card.

- **Bambu Lab Printer Status** shows up to 12 printers in one card. Select a printer to open its controls.
- **Bambu Lab Single Printer 1** through **Bambu Lab Single Printer 4** each monitor one printer. After adding a card, open its action menu and use **Choose Printer** to pick from your configured printers. Each card remembers its own selection. Raycast has four widget slots in total.

Use **Configure Widget** on a card to choose whether to show print progress, time remaining, and temperatures. Each single-printer card can also show the current job, layer count, and AMS filament colors while the printer is idle. Up to four colors appear as separate dots. Larger sets use compact palettes. Hover over the colors to see their slots and materials.

Widgets check printer status every 30 seconds while visible and every minute in the background. Use **Refresh Printer Status** in the action menu to check immediately.

## 🔥 Daily Use Cases

- **The "Quick Check":** You're working, just hit your shortcut to see if the print is done.
- **The "Lazy Upload":** Slice your model, export to `.3mf`, upload via Raycast, and hit print. Zero steps left.
- **The "Oops" Moment:** You hear a fail? Emergency stop the printer instantly from your keyboard.
- **The "Night Mode":** Turn off the printer light remotely without getting up.

## ⚠️ Compatibility

Verified and tested on:
- **Bambu Lab A1**
- **Bambu Lab A1 Mini**

*Should also work with P1 and X1 series (uses standard Bambu MQTT protocol).*

## 👥 Contributors

Made with 🧡 by **[johancvl](https://github.com/cavalluccijohann)**.
