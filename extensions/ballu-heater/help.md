Ballu heaters run on **Tuya**, a smart-home platform. To control your heater, the extension needs two values from Tuya: the heater's **Device ID** and its **Local Key**. You only get them once.

**1. Move the heater to Smart Life**

The Ballu app keeps the key hidden. Smart Life is Tuya's own free app, with the same controls.

1. In the Ballu app, remove the heater.
2. Install Smart Life ([iPhone](https://apps.apple.com/us/app/smartlife-smart-living/id1115101477), [Android](https://play.google.com/store/apps/details?id=com.tuya.smartlife)) and sign up with your country.
3. Tap **+ Add Device** and add the heater.

**2. Get the Device ID and Local Key**

1. Sign up for a free developer account at [platform.tuya.com](https://platform.tuya.com).
2. Create a **Cloud project** in your region's data center.
3. In the project, open **Devices → Link App Account**. In Smart Life, tap **Me**, then the scan icon, and scan the code.
4. Open **Devices → All Devices** and copy your heater's **Device ID**. Smart Life calls the same value **Virtual ID**.
5. Open **API Explorer → Query device details** for your heater and copy `local_key`.

**3. IP Address (optional)**

Leave it empty. The extension finds the heater on your network. Fill it in only if Ballu Doctor can't find the heater. Then use the address from your router's device list, matching the Mac address that Smart Life shows. Don't use the IP shown in Smart Life. That's your home's public address.

[Full setup guide](https://github.com/raycast/extensions/tree/main/extensions/ballu-heater#readme)
