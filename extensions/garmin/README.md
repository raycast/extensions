# Garmin for Raycast

See your Garmin Connect steps, resting heart rate, stress, and sleep in Raycast Root Search on macOS and Windows.

![A seven-day steps chart and today's step goal ring side by side in Raycast Root Search](assets/widget-preview.png)

## Widgets

| Widget            | What it shows                                                                                                                                                                                       | Refresh interval |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| **Health Trends** | Seven-day charts for steps, resting heart rate, daily stress, and sleep duration. The steps chart includes your Garmin step goal, and the sleep chart shows your latest sleep score when available. | 30 minutes       |
| **Today's Rings** | Rings for today's step goal progress, resting heart rate, average stress, and your latest recorded sleep.                                                                                           | 15 minutes       |

Use the widget menu to refresh on demand, open Garmin Connect, or change the extension settings.

## Setup

You’ll need Raycast 2.16 or later, Node.js 22.22.2 or a newer supported LTS version with npm, and a Garmin Connect account with access to **Personal API Key**. [Raycast 2.16 release notes](https://www.rayca.st/changelog/macos/2-16)

1. Clone the repository and start the extension in development mode.

   ```sh
   git clone https://github.com/talalong/garmin-connect.git
   cd garmin-connect
   npm ci
   npm run dev
   ```

2. Sign in to Garmin Connect in your browser and create a key under **Personal API Key**.
3. Open **Garmin** in Raycast’s extension settings and paste the key into **Garmin Personal API Key**. Select **Global (garmin.com)** or **China (garmin.cn)** to match your account.
4. Open **Manage Widgets** in Raycast and add **Health Trends**, **Today's Rings**, or both. Clear the search field to see your widgets in Root Search. [Raycast widget guide](https://manual.raycast.com/widgets)

![Garmin extension settings showing the masked API key, region selector, and previews of both widgets](assets/extension-settings.png)

If a widget is empty, sync your watch with Garmin Connect and choose **Refresh** from the widget menu. If Raycast reports that the key was rejected, choose **Open Widget Settings** and enter a new key.

## Development

```sh
npm run lint
npm run typecheck
npm test
npm run build
```
