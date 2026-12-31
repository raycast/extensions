import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BusyApi } from "../src/api/busy-api";
import { BusyApi as Api } from "../src/api/busy-api";
import { BusyClient } from "../src/api/client";
import { toClientConfig } from "../src/preferences/config";
import { getRunningApp, launchApp, listApps, quitApp, restartApp } from "../src/services/apps";
import { setBrightness, setVolume } from "../src/services/controls";
import { getBrightness, getDashboard, getFrontScreen } from "../src/services/device";
import { clearDisplay, playSound, sendAnimation, sendImage, sendText, stopSound } from "../src/services/media";
import { STOCK_ANIMATIONS, STOCK_IMAGES, STOCK_SOUNDS } from "../src/services/stock";
import { setPaused, startSession, stopTimer } from "../src/services/timer";
import type { Brightness } from "../src/types/display";

/**
 * Runs against a real BUSY Bar or the BUSY Bar Emulator, and only when
 * BUSY_BAR_HOST is set. It changes the display for a short time and restores
 * the brightness, the volume, and the running app.
 */
const host = process.env.BUSY_BAR_HOST;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.runIf(host)("BUSY Bar", () => {
  let api: BusyApi;
  let original: { brightness: Brightness; volume: number; app: string | null | undefined };

  const screen = async () => (await getFrontScreen(api)).toString("base64");
  async function expectScreenChange(action: () => Promise<unknown>) {
    const before = await screen();
    await action();
    await expect.poll(screen, { timeout: 4000 }).not.toBe(before);
  }

  beforeAll(async () => {
    api = new Api(new BusyClient(toClientConfig({ host, password: process.env.BUSY_BAR_PASSWORD, timeout: "5" })));
    await api.version();
    const { snapshot } = await api.snapshot();
    if (snapshot.type !== "NOT_STARTED") throw new Error("Stop the active BUSY session before this test.");
    original = {
      brightness: await getBrightness(api),
      volume: Math.round((await api.volume()).volume),
      app: await getRunningApp(api).catch(() => undefined),
    };
  }, 60_000);

  afterAll(async () => {
    if (!original) return;
    const { app, brightness, volume } = original;
    const steps = [
      () => stopTimer(api),
      () => stopSound(api),
      () => clearDisplay(api),
      () => setBrightness(api, brightness),
      () => setVolume(api, volume),
      async () => {
        if (app) await launchApp(api, { id: app, name: "The original app" });
      },
    ];
    const errors: unknown[] = [];
    for (const step of steps) {
      try {
        await step();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) throw new AggregateError(errors, "The device was not fully restored.");
  }, 60_000);

  it("reads the dashboard", async () => {
    const dashboard = await getDashboard(api);
    expect(dashboard.status.firmware.version).toMatch(/^\d/);
    expect(dashboard.screen.ok && dashboard.brightness.ok && dashboard.volume.ok && dashboard.timer.ok).toBe(true);
  });

  it("launches, restarts, and quits an app", async (context) => {
    const [app] = await listApps(api);
    if (!app) return context.skip("No app is installed");
    if (original.app) await quitApp(api, original.app);
    await expectScreenChange(() => launchApp(api, app));
    await restartApp(api, app);
    await expect(quitApp(api, app.id)).resolves.toBe(true);
  });

  it("changes brightness and volume", async () => {
    await expect(setBrightness(api, 35)).resolves.toBe(35);
    await expect(setVolume(api, 15)).resolves.toBe(15);
  });

  it("shows text and an image, and clears them", async () => {
    await expectScreenChange(() => sendText(api, { text: "BUSY", font: "bold", color: "#00FF60", duration: 0 }));
    await expectScreenChange(() => sendImage(api, { file: "assets/extension-icon.png" }, 0));
    await expectScreenChange(() => clearDisplay(api));
  });

  it("accepts all listed stock media", { timeout: 60_000 }, async () => {
    for (const item of STOCK_IMAGES) await sendImage(api, { stock: item.path }, 0);
    for (const item of STOCK_ANIMATIONS) await expectScreenChange(() => sendAnimation(api, { stock: item.path }, 0));
    for (const item of STOCK_SOUNDS) await playSound(api, { stock: item.path });
    await pause(200);
    await stopSound(api);
  });

  it("starts, pauses, resumes, and stops a timer", async () => {
    await clearDisplay(api);
    await expectScreenChange(() => startSession(api, 5));
    await setPaused(api, true);
    await setPaused(api, false);
    await stopTimer(api);
  });
});
