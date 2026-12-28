# Netfox for Raycast

> **This extension needs the free Netfox app for macOS**, open, with **Allow AI assistants and Raycast** on in its Settings > Integrations (**Allow AI assistants** in 0.64). It shows in Raycast what Netfox already knows about your network, and has nothing to show without it.
>
> **[Download Netfox](https://netfox.app/download)** · free · macOS 15.6 Sequoia or later · Universal · signed and notarized · [netfox.app](https://netfox.app)

![Netfox, the native network monitor for macOS](media/netfox-app.png)

[Netfox](https://netfox.app) is a native macOS app that watches your home network: who is on it, what is new, which ports are open and which of them are a risk. No account, no cloud, no telemetry: what it learns stays on your Mac, unless you let an AI assistant read it.

This extension answers the quick questions from Raycast. _What is 192.168.1.57? Who joined since yesterday? Can the whole Wi-Fi open the server I just started?_

## Get started

1. **[Download Netfox](https://netfox.app/download)** and open it. It finds the devices on your network by itself: [Getting started](https://netfox.app/docs/getting-started).
2. In Netfox, open **Settings > Integrations** (`⌘,`) and turn on **Allow AI assistants and Raycast** (**Allow AI assistants** in 0.64). It is off until you say so, and it is the same consent for this extension. Nothing else has to be installed there.
3. Run **Devices** in Raycast.

![Netfox's Settings, Integrations: the Allow AI assistants and Raycast switch](media/netfox-settings-integrations.png)

**Requires Netfox 0.64 or later.** The extension asks the app through its own command, and only while Netfox is open; its menu bar icon is enough, the window can stay closed. When Netfox is closed, missing, too old or not allowed to answer, each command says which, with the way out.

## Commands

### Devices

Every device Netfox knows, online or not. Search by any part of a name, an IP or MAC address, a maker, a kind or a service: `1.57`, `canon`, `aa-bb-cc`. The side pane shows its services, its open ports, its risk and why, and when it was first and last seen.

- `↵` for the device in full: the findings with what to do about them, what each open port said of itself, its history
- open its web page, connect with SSH, copy its IP address (`⌘⇧C`) or MAC address (`⌘⇧M`)
- filter by online, at risk, or not scanned

### New Devices

What joined your network since the last time you looked, and what joined before it. Opening the command is the look; close it and open it again within ten minutes and the same devices are still marked as new.

### New Devices Menu Bar

How many devices joined since you last looked, with their names and Netfox's latest alerts, up to five from the last week. It asks Netfox every five minutes and each time you open the menu. Leave it always there, or show it only when a device is new.

### Exposed Services

The devices at risk with the reason, worst first, and every open port with the devices that answer on it.

### This Mac's Listeners

The ports your own programs listen on, read now: which the network can reach, and which only this Mac can. The macOS firewall is not checked, and the command says so.

## What it does not know, it says

A device whose ports were never scanned has no risk to show: it reads **Not Scanned**, never _safe_. Scan it in Netfox and it gets one.

When Netfox is closed, Devices, New Devices and Exposed Services show its last answer, with how old it is on the first row. The list of this Mac's ports is never shown old: an hour later it would answer wrongly. The menu bar shows no number until Netfox answers again.

## Ask `@netfox`

In Raycast AI:

- "What is 192.168.1.57?"
- "Who joined my network this week?"
- "Is anything on my network a risk?"
- "Can other people on the Wi-Fi reach the server I just started on port 3000?"
- "Any alerts today?"

Every tool is read-only.

## Preferences

- **SSH User**: the user name for Connect with SSH. Empty, your own or the one in your SSH configuration.
- **New Devices Menu Bar**: show the icon only when a device is new.

## Privacy

- **It scans nothing.** The extension asks the Netfox on your Mac what it already knows; it sends nothing on your network and changes nothing, on a device or in Netfox.
- **Nothing leaves your Mac**, unless you ask `@netfox`: then Raycast AI receives what the tool returns, names, addresses and open ports included, as with any AI extension.
- The last answer is kept in Raycast's encrypted storage. Turn the switch off in Netfox and it is hidden, then deleted, the next time the extension asks while Netfox is open.
- A device chooses its own name, and could choose a harmful one. Links and SSH commands are built from its numeric address only, never from its name.
- With Netfox's [Demo Mode](https://netfox.app/docs/settings#demo-mode) on, names and MAC addresses arrive already masked.

## Links

- [netfox.app](https://netfox.app) · [Download](https://netfox.app/download) · [Documentation](https://netfox.app/docs) · [FAQ](https://netfox.app/docs/faq) · [Privacy](https://netfox.app/docs/privacy)
- [The netfox command and AI assistants](https://netfox.app/docs/ai-assistants) · [Who is on my network?](https://netfox.app/docs/guides/who-is-on-my-network) · [Is my dev server reachable from the LAN?](https://netfox.app/docs/guides/dev-server-reachable-from-lan)
- [Netfox Tutorials on YouTube](https://www.youtube.com/playlist?list=PLW8OHY697Uys) · [@gfazioli on X](https://x.com/gfazioli)
- Netfox is free. If you find it useful, consider [sponsoring it](https://github.com/sponsors/gfazioli).
