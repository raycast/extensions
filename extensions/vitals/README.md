# Vitals

What is using your Mac, app by app, from [Vitals](https://vitalsmac.com), the Activity Monitor alternative for Mac.

Vitals counts every helper process under the app that started it, so Chrome is one row with one figure instead of dozens of "Google Chrome Helper" processes. This extension asks the running Vitals app through its `vitals` command and shows the answers in Raycast.

**Vitals is a paid Mac app.** The free trial lasts 3 days with every feature, and needs no account or card. After that, Vitals is a one-time purchase per Mac, with no subscription. See [vitalsmac.com/pricing](https://vitalsmac.com/pricing). The extension itself is free, but it needs Vitals installed to show anything.

## Commands

- **Top Apps**: the apps using the most CPU, memory, energy, disk or network, refreshed every few seconds. The order holds while you move through the list, so the row you pick stays put; ⌘R ranks it again. Quit, suspend or resume an app, or show it in Vitals. A quicklink can open it on one ranking: `raycast://extensions/attacomsian/vitals/top-apps?launchContext=%7B%22by%22%3A%22memory%22%7D`.
- **Check My Mac**: CPU, memory, GPU, temperature, disk, network and battery, and anything Vitals has noticed, such as an idle dev server or an app keeping the Mac awake.
- **Ports**: what is listening on each port, which project it belongs to, and whether other devices can reach it. Open it in the browser or stop it.
- **Dev Servers**: project folders with something running, and the dev servers nobody is using, with Stop All Idle Servers.
- **Coding Agents**: Claude Code, Codex, Gemini CLI and the other agents running now, whether each is working or waiting for you, and what it started.
- **AI Plan Limits**: what is left of your Claude, Codex, GitHub Copilot, Cursor and other plans, and when each resets. Also as a menu bar command.
- **Network Addresses** and **Copy IP Address**: your Mac's IP, IPv6 and MAC addresses, router and DNS. The public IP address only when you ask, from ipquery.io.
- **Battery**: the charge, how long a charge lasts, the battery's health and the apps drawing the most power.
- **Homebrew Updates**: the packages with an update waiting.
- **Mute Vitals Alerts**, **Turn Vitals Alerts Back On**, **Run Fans at Full Speed**, **Set Fans to Automatic**, **Open Vitals** and **Show or Hide Vitals Dropdown**.

## Widgets

Add them to the top of Raycast's root search from Manage Widgets. They stay live while Raycast is open.

- **Mac at a Glance**: CPU, memory, free disk space and battery, each with its ring.
- **Sensors**: CPU and GPU temperatures and every fan as dials, with the fans at full speed or back to automatic a click away.
- **Battery**: the charge, how long it lasts, the battery's health and what the Mac is drawing.
- **Today**: CPU, memory, power and the hottest reading hour by hour since midnight, with where each is now.
- **Top Apps**: the six apps using the most, by CPU, memory, energy, disk or network, chosen in the widget's settings.
- **AI Plan Limits**: what is left of each AI plan, the one closest to running out first, and when it resets.
- **Coding Agents**: sessions by project, the ones waiting for you first.
- **Dev Servers**: projects with a port open, the idle ones first, each a click from the browser.
- **Network**: download and upload speeds, and this Mac's IP address to copy.
- **What's Wrong**: everything Vitals has noticed, each with where to deal with it.

## Quitting and stopping

Nothing is quit without Vitals' verdict. When Vitals says it is safe, Raycast asks you to confirm. When it needs a closer look, such as an app with windows open that may hold unsaved work, Vitals asks you in its own window and shows what would stop with it. What macOS needs is never quit.

## Requirements

- [Vitals](https://vitalsmac.com) 1.16.4 or later, running: a paid app with a 3-day free trial ([pricing](https://vitalsmac.com/pricing)).
- macOS 15 or later.
- **Let AI Assistants Ask Vitals** turned on in Vitals → Settings → Integrations. The extension asks Vitals through its `vitals` command, which answers only when this is on.
- AI Plan Limits needs **Show Usage Limits of Your AI Plans** turned on in Vitals → Settings → Integrations. Setting the fans needs **Full System Metrics**.

Everything is read on your Mac by the Vitals app. The extension sends none of it anywhere. The icons of AI tools and coding agents are loaded through Raycast's favicon service, by the tool's website address only. The public IP address is asked of ipquery.io only when you choose Show Public IP Address.
