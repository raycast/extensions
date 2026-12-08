# Ballu Heater

Control one Ballu infrared space heater from Raycast, over your home network. Commands, a menu bar item and Raycast AI talk to the heater directly using the Tuya local protocol. Setup uses Tuya's website once to get the heater's Local Key. After that, control stays on your network: nothing goes through the cloud, and you don't need to open the Ballu or Smart Life app.

The extension is narrow on purpose: one brand, one device. For general Tuya devices, see the `tuya-smart` extension in the Raycast Store.

## Setup

Ballu heaters run on Tuya, a smart-home platform that many brands build their apps on. The extension talks to the heater directly over your home network, which needs two values: the heater's Device ID and its Local Key. It finds the heater's IP address on your network by itself. The Ballu app doesn't expose the Local Key, so the heater has to move to Tuya's own app first.

### 1. Move the heater to Smart Life

Smart Life is Tuya's free app ([iPhone](https://apps.apple.com/us/app/smartlife-smart-living/id1115101477), [Android](https://play.google.com/store/apps/details?id=com.tuya.smartlife)). It's a separate app from Ballu's, but it shows the same controls for the heater.

1. In the Ballu app, remove the heater. A Tuya device belongs to one app account at a time, so the Ballu app loses it.
2. Install Smart Life and sign up, choosing your country.
3. Add the heater with **+ Add Device**, putting it into pairing mode the same way you did for the Ballu app.

### 2. Get the Device ID and Local Key

Smart Life doesn't show the Local Key. You get both values once from Tuya's developer platform, with a free account. Tuya renames these menus from time to time; if yours differ, look for the option that links your app account to the project, and for an API Explorer call that returns your device's details.

1. Sign up at [platform.tuya.com](https://platform.tuya.com) and create a **Cloud project**. Pick the data center for your region (Western America for the United States).
2. In the project, open **Devices → Link App Account** and show the QR code. In Smart Life, tap **Me**, then the scan icon at the top right, and scan it.
3. Open **Devices → All Devices**. Your heater is listed with its **Device ID**. Smart Life shows the same value as **Virtual ID** under Device Information.
4. Open **API Explorer → Query device details** for your heater and copy `local_key` from the response.

Treat the Local Key like a password. Don't paste it into screenshots, issues or chat. If you ever re-pair the heater, it gets a new Local Key and you need to fetch it again.

### 3. IP address (optional)

Usually not needed: the extension finds the heater on your network. Set IP Address only if Ballu Doctor says it can't find it.

If you do set it, use the heater's address on your home network, such as `192.168.1.50`. Find the heater in your router's list of connected devices. The **Mac** address shown in Smart Life's Device Information helps you pick it out. Don't use the **IP** shown in Smart Life's Device Information. That's your home's public internet address, not the heater's. A set address is used as given, so add a DHCP reservation for the heater in your router to keep it from changing.

When IP Address is empty, the extension remembers the address it found. If the heater later moves to a new address, the extension searches again once and retries.

### 4. Pick the protocol version

Leave Protocol Version at 3.5 for the Ballu v4.4 model. Choose 3.3 or 3.4 only if you have an older model that doesn't respond on 3.5.

### Preferences

| Preference                  | Required | Notes                                                          |
| --------------------------- | -------- | -------------------------------------------------------------- |
| Device ID                   | Yes      | Tuya console → Devices → All Devices (Smart Life: Virtual ID). |
| Local Key                   | Yes      | From the Tuya IoT Platform. Stored as a password field.        |
| IP Address                  | No       | Leave empty to find the heater automatically.                  |
| Temperature Unit            | No       | Follow the heater (default), Fahrenheit or Celsius.            |
| Safety: Prevent overheating | No       | On by default. See below.                                      |
| Protocol Version            | No       | 3.5 (default), 3.4 or 3.3.                                     |

## Commands

| Command                       | What it does                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| Ballu Doctor                  | Checks your settings, the network and the key in order, and says what to fix.             |
| Set Temperature               | Sets the target temperature in your display unit.                                         |
| Set Mode                      | Switches between Comfort, Eco and Boost.                                                  |
| Set Power Level               | Chooses 750 W or 1500 W.                                                                  |
| Set Timer                     | Turns the heater off after 1 to 6 hours, or cancels the timer (Off).                      |
| Toggle Child Lock             | Locks or unlocks the control panel.                                                       |
| Toggle Heater                 | Turns the heater on if it's off, and off if it's on.                                      |
| Show Ballu Heater in Menu Bar | Shows the room temperature and controls the heater from its menu. Refreshes every minute. |

Set Temperature, Set Mode and Set Power Level turn the heater on first if it's off, and tell you they did.

### Raycast AI

Mention `@ballu-heater` in Raycast AI. Tools are available for status, temperature, mode, power level, timer, child lock and power. Only turning the heater on with the power tool asks you to confirm first. Setting the temperature, mode or power level turns the heater on without asking, and says it did.

## Prevent overheating

The "Safety" preference, labeled "Prevent overheating", is on by default. It caps the target temperature at 80°F (27°C). The cap also applies after a mode change, so switching modes can't push the target above it. When a value is capped, the command or AI tool says so. Turn the preference off to allow the heater's full range.

## Heater behavior to know about

On the tested heater, Eco mode changes the heater's own target temperature (to 77°F) and switches it to 1500 W a few seconds after you select the mode. This comes from the heater, not the extension. If you set a target right after switching to Eco, expect the heater to override it.

Because the power level changes a few seconds after the mode, Set Mode (and the menu bar and the AI tool) checks the heater again for up to about 6 seconds after a mode change. If the power level changed, you see a second message: "Heater is now running at 1500 W" while it's heating, or "Power level changed to 1500 W" when it's in standby or off.

A change counts as done only when the heater echoes the new value back, within 5 seconds. If no echo arrives, the command says "Heater didn't confirm the change" and sends nothing more to the heater. A retry timer inside the Tuya library can stay scheduled for up to about 31 seconds after that, but it never sends anything. If a heater ever answers a status request with a format error, the library can also keep one more timer of up to 5 seconds, which likewise sends nothing. The tested heater has never done this.

## Troubleshooting

Run **Ballu Doctor** first; it tells you which setting is wrong.

**The heater didn't answer, so check the Local Key and IP Address in preferences.**
On the tested heater, a wrong Local Key gets no reply at all instead of a rejection, so a bad key shows up as this message. Re-copy the Local Key, then confirm the IP address is current and the heater is on the same network as your Mac.

**Couldn't find the heater on this network.**
IP Address is empty and the heater didn't answer the search. Check that the heater is on and on the same Wi-Fi as your Mac (not a guest network or separate VLAN). Some networks block the search; if so, set IP Address to the heater's address from your router.

**Couldn't reach the heater at its IP address.**
The address isn't reachable. Check that the IP matches the heater's current address in your router, and that your Mac and the heater are on the same network (not a guest network or separate VLAN).

**Heater didn't confirm the change**
The command was sent but the heater didn't report the new state. Try again. If it keeps happening, check the Protocol Version preference.

**Enter the temperature as a number**
Set Temperature needs a plain number, such as `72`, in your display unit.

**That value isn't valid**
A mode, power level, timer or on/off value wasn't one the heater accepts. Pick one of the listed options.

**Heater sent an unexpected response**
The reply couldn't be read. This usually points to the wrong Protocol Version, or another app holding a connection to the heater. Check the Protocol Version and close the Smart Life app.

**The heater rejected the Device ID or Local Key.**
This is rarely seen on protocol 3.5, where a wrong key usually shows up as "The heater didn't answer…" instead. Re-copy the Device ID and Local Key from Tuya's developer platform. If you re-paired the heater in Smart Life, the Local Key changed and you need to fetch it again.
