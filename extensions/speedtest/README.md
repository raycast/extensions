<div align="center">
  <img
    src="https://github.com/raycast/extensions/blob/main/extensions/speedtest/assets/speedtest.png?raw=true"
    width="50"
  />

Unlock the true potential of your internet connection with Raycast's Speedtest extension. Powered by [speedtest.net](https://speedtest.net) 🚀, this tool gives you the lowdown on your network's performance in seconds.


  <p>
    <a href="https://www.raycast.com/tonka3000/speedtest">
      <img src="https://img.shields.io/badge/Raycast-store-red.svg"
        alt="Find this extension on the Raycast store"
      />
    </a>
    <a
      href="https://github.com/raycast/extensions/blob/master/LICENSE"
    >
      <img
        src="https://img.shields.io/badge/license-MIT-blue.svg"
        alt="raycast-extensions is released under the MIT license."
      />
    </a>
    <img
      src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg"
      alt="PRs welcome!"
    />
    <a href="https://twitter.com/intent/follow?screen_name=tonka_2000">
      <img
        src="https://img.shields.io/twitter/follow/tonka_2000.svg?label=Follow%20@tonka_2000"
        alt="Follow @tonka_2000"
      />
    </a>
    <a href="https://open.vscode.dev/organization/repository">
      <img
        src="https://open.vscode.dev/badges/open-in-vscode.svg"
        alt="Open in Visual Studio Code"
      />
    </a>
  </p>
</div>


## **Key Features**

* Precise internet speed tests using the official [speedtest.net CLI](https://www.speedtest.net/apps/cli)  
* Automatic CLI download and setup  
* Comprehensive metrics: Download speed, upload speed, latency, and jitter
* Live speed meter: a speedometer that follows the running phase (ping → download → upload), a bandwidth-over-time chart, and both meters side by side when the test finishes
* Everything else (ISP, server, latency details, call/stream quality, result link) stays visible in the side panel, and the classic detailed list is one shortcut away (`⌘ L`)

## **Widgets**

**Last Speed Test** shows the download, upload and ping of the newest test in **Speed Test History**. Hover a value to see when the test ran, the server and the ISP. After 24 hours the values are marked as out of date. The widget never starts a test on its own. It follows the history preferences: tests outside the limits do not show, and with **History Size** set to **Off**, new tests do not show. The widget itself never removes a test. A test you remove from the history also leaves the card.

* **Open Results in Browser** (the main action when the result has a link) opens the result on speedtest.net.
* **Run Speedtest** opens the Test Internet Speed command, which starts a new test. With no saved test yet, this is the main action.
* **Copy Results** copies the last result as text.
* **Open Speed Test History** opens the saved tests.

## **Why Raycast Speedtest?**

Your internet speed can make or break your productivity. Whether it’s video calls, streaming 4K content, or online gaming, knowing your network performance is crucial.

Raycast Speedtest gives you the real-time data you need to:

* Optimize your home network setup  
* Troubleshoot connectivity issues  
* Ensure you're getting the bandwidth you're paying for from your ISP

## **Tech Specs**

* Measures download and upload speeds in Mbps  
* Calculates latency and jitter for a complete network profile  
* Supports both Wi-Fi and broadband connections

## **How to Get Started**

1. Install the Raycast Speedtest extension  
2. Fire up Raycast and type "speedtest"  
3. Watch the meter run; press `⌘ L` for the detailed list, `⌘ R` to run the test again

> **Note:** Ookla rate-limits the CLI. If you run the test many times in a short period you will see a "rate limit reached" message; wait a few minutes and try again.


## **Speed Test History**

Open **Speed Test History** to browse the completed tests saved on this computer.

- **History Size** keeps the newest tests. Choose a preset or **Custom**, then set **Custom History Size** to a whole number from 1 to 1000.
- **History Retention Days** takes a whole number from 1 to 3650. Leave it blank or set it to 0 to keep records indefinitely, subject to the count limit.

Opening history or saving a test permanently removes records outside these limits. **Off** stops saving new tests without clearing existing ones; the age limit still applies when you open history.

## ⚠️ Speedtest.net CLI license agreements ⚠️

This extension command automatically agree the license agreements of the official [speedtest.net CLI](https://www.speedtest.net/apps/cli) for easy usage.

- [Ookla terms of use](https://www.speedtest.net/about/terms)
- [EULA](https://www.speedtest.net/de/about/eula)
- [GDPR-dpa](https://www.speedtest.net/gdpr-dpa)

So by starting the command you accept the license agreements from above. If you don't agree, don't start the extension command!

## Showcases

![speedtest](https://user-images.githubusercontent.com/3163807/140621645-6e885f09-a5f5-4506-a085-b0841ab754a6.png)


## **FAQs**

### **What's a good speed test result?** 

It depends on your needs, but for smooth 4K streaming and lag-free gaming, aim for at least 25 Mbps download and 3 Mbps upload.

### **How often should I run a speed test?**

Run tests regularly to track your network performance over time. Pro tip: Test during peak and off-peak hours to see how your ISP holds up.

### **Can I test my VPN speed?**

Absolutely\! Raycast Speedtest works seamlessly with VPNs, helping you find the fastest server for your needs.

### **Will this work with my gigabit connection?**

You bet\! Raycast Speedtest can handle even the beefiest broadband connections.
