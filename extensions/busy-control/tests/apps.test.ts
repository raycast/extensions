import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getRunningApp, launchApp, listApps, quitApp, restartApp } from "../src/services/apps";
import { APPLICATION } from "../src/services/media";
import { MockBar } from "./mock-bar";

const app = (id: string, name: string, is_debug = false) => ({
  id,
  name,
  is_debug,
  version: "1.0.0",
  api_version: "29.0.0",
  author: "Example",
  description: "",
  icon_path: "",
});
const CLOCK = app("com.example.clock", "Clock");

let bar: MockBar;
let running: string | null;

beforeEach(async () => {
  running = null;
  bar = await new MockBar().start();
  bar
    .on("GET apps/running", () =>
      running ? { body: { app_id: running } } : { status: 404, body: { error: "No app is running" } },
    )
    .on("POST apps/launch", ({ path }) => {
      running = new URLSearchParams(path.split("?")[1]).get("app_id");
      return {};
    })
    .on("POST apps/quit", () => {
      running = null;
      return {};
    })
    .on("DELETE display/draw", { status: 400, body: { error: "not displaying anything" } });
});
afterEach(() => bar.stop());

describe("apps", () => {
  it("lists user apps by name and hides debug apps", async () => {
    bar.on("GET apps/list", {
      body: { apps: [app("com.example.weather", "Weather"), CLOCK, app("com.example.debug", "Debug", true)] },
    });
    expect((await listApps(bar.api())).map((item) => item.name)).toEqual(["Clock", "Weather"]);
  });

  it("returns null when no app runs", async () => {
    await expect(getRunningApp(bar.api())).resolves.toBeNull();
  });

  it("launches an app, confirms that it runs, and removes sent content that would hide it", async () => {
    await launchApp(bar.api(), CLOCK);
    expect(bar.calls()).toEqual([
      "POST apps/launch?app_id=com.example.clock",
      "GET apps/running",
      `DELETE display/draw?application_name=${APPLICATION}`,
    ]);
  });

  it("fails when the device accepts a launch but the app does not run", async () => {
    bar.on("POST apps/launch");
    await expect(launchApp(bar.api(), CLOCK)).rejects.toThrow("Clock is not running");
    expect(bar.calls().some((call) => call.startsWith("DELETE"))).toBe(false);
  });

  it("explains that a removed app cannot start", async () => {
    bar.on("POST apps/launch", { status: 404, body: { error: "Not found" } });
    await expect(launchApp(bar.api(), CLOCK)).rejects.toThrow("no longer installed");
  });

  it("quits the running app", async () => {
    running = CLOCK.id;
    await expect(quitApp(bar.api(), CLOCK.id)).resolves.toBe(true);
    expect(running).toBeNull();
  });

  it("does not send quit when no app runs", async () => {
    await expect(quitApp(bar.api(), CLOCK.id)).resolves.toBe(false);
    expect(bar.calls()).not.toContain("POST apps/quit");
  });

  it("does not quit another app than the selected one", async () => {
    running = "com.example.weather";
    await expect(quitApp(bar.api(), CLOCK.id)).resolves.toBe(false);
    expect(running).toBe("com.example.weather");
  });

  it("separates an incompatible app from an occupied device", async () => {
    const answer = (error: string) => bar.on("POST apps/launch", { status: 409, body: { error } });
    answer("API version required by the application is not compatible with the firmware");
    await expect(launchApp(bar.api(), CLOCK)).rejects.toMatchObject({ kind: "unsupported" });
    answer("A higher-priority application is already running");
    await expect(launchApp(bar.api(), CLOCK)).rejects.toMatchObject({ kind: "conflict" });
  });

  it("restarts with quit and then launch", async () => {
    running = CLOCK.id;
    await restartApp(bar.api(), CLOCK);
    expect(bar.calls().filter((call) => call.startsWith("POST"))).toEqual([
      "POST apps/quit",
      "POST apps/launch?app_id=com.example.clock",
    ]);
  });

  it("launches, quits, and restarts on firmware that cannot report the running app", async () => {
    bar.on("GET apps/running", { status: 404, raw: "<!doctype html><html></html>" });
    await expect(launchApp(bar.api(), CLOCK)).resolves.toBeUndefined();
    await expect(quitApp(bar.api(), CLOCK.id)).resolves.toBe(true);
    bar.on("POST apps/quit", { status: 409, body: { error: "application is not running" } });
    await expect(quitApp(bar.api(), CLOCK.id)).resolves.toBe(false);
    await expect(restartApp(bar.api(), CLOCK)).resolves.toBeUndefined();
  });
});
