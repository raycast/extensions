import { Action, ActionPanel, Detail } from "@raycast/api";

const markdown = `# Turn On Debugging on the Device

ADB can install apps only after you turn on debugging on the device once. Menu names differ between brands and Android versions, so look for the closest match.

## 1. Unlock Developer options

Find the build number in the device's About screen and select it 7 times, until it says "You are now a developer". Common places:

- **Phones and tablets:** Settings → About phone → **Build number** (on some brands it's inside *Software information*).
- **Google TV:** Settings → System → About → **Android TV OS build**.
- **Android TV:** Settings → Device Preferences → About → **Build**.

## 2. Turn on debugging

Open **Developer options** (usually under System, or next to About) and turn on one of these:

- **USB debugging** — for a cable connection. On most TVs and TV boxes this also allows ADB over Wi-Fi.
- **Network debugging** / **ADB over network**, if the device has it.
- **Wireless debugging** (Android 11 and later, newer Google TV). Then use **Pair with Code…** (⌘⇧P) here and enter the code the device shows under *Pair device with pairing code*.

## 3. Connect

- **By cable:** plug the device in. It appears under *Connected by USB*; choose **Save Device**.
- **Over Wi-Fi:** keep the device and this Mac on the same network, then pick it under *Found on Network* (or add it by IP address with ⌘N — the IP is in the device's network settings).

On the device, choose **Allow** in the *Allow USB debugging?* prompt and tick **Always allow from this computer**.

## Tips

- If macOS asks whether Raycast may find devices on your local network, allow it; otherwise devices can't be found over Wi-Fi.
- The extension finds a Wi-Fi device again if your router gives it a new IP address. A fixed (reserved) IP in the router makes this instant.
- Some devices turn debugging off after a restart or software update. Turn it on again if connecting stops working.
`;

export function SetupGuide() {
  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open Android Developer Options Help"
            url="https://developer.android.com/studio/debug/dev-options"
          />
        </ActionPanel>
      }
    />
  );
}
