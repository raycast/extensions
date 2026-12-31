import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parsePercent, setBrightness, setMode, setVolume } from "../src/services/controls";
import { getDashboard, testConnection } from "../src/services/device";
import {
  describeTimer,
  getTimeLeft,
  parseMinutes,
  setPaused,
  startProfile,
  startSession,
  stopTimer,
} from "../src/services/timer";
import type { TimerSnapshot } from "../src/types/schemas";
import { formatUptime } from "../src/utils/uptime";
import { MockBar } from "./mock-bar";

const look = { theme: "busy", show_work_phase_only: false, trigger_smart_home: true };
const idle: TimerSnapshot = {
  snapshot: { type: "NOT_STARTED", busy_bar_settings: look },
  snapshot_timestamp_ms: 0,
};
const interval = {
  type: "INTERVAL",
  interval_work_ms: 1_200_000,
  interval_rest_ms: 300_000,
  interval_work_cycles_count: 3,
  is_autostart_enabled: false,
} as const;
const status = {
  device: { serial_number: "TEST", otp_model: "BB.1" },
  firmware: { version: "1.6.2", build_date: "2026-01-01" },
  system: { api_semver: "29.1.0", uptime: "00d 00h 01m 00s", auto_update_enabled: true },
  power: { state: "charged", battery_charge: 100 },
};

let bar: MockBar;
let timer: TimerSnapshot;

beforeEach(async () => {
  timer = idle;
  bar = await new MockBar().start();
  bar
    .on("GET busy/snapshot", () => ({ body: timer }))
    .on("PUT busy/snapshot", ({ body }) => {
      timer = JSON.parse(body.toString());
      return {};
    })
    .on("GET busy/profiles/busy", {
      body: { id: "profile", title: "BUSY", timer_settings: interval, busy_bar_settings: look },
    });
});
afterEach(() => bar.stop());

describe("brightness, volume, and mode", () => {
  it("sets brightness and reads it back", async () => {
    let value = "auto";
    bar
      .on("GET display/brightness", () => ({ body: { value } }))
      .on("POST display/brightness", ({ path }) => {
        value = path.split("value=")[1];
        return {};
      });
    await expect(setBrightness(bar.api(), 40)).resolves.toBe(40);
    await expect(setBrightness(bar.api(), "auto")).resolves.toBe("auto");
  });

  it("fails when the device keeps the old value", async () => {
    bar.on("GET audio/volume", { body: { volume: 10 } }).on("POST audio/volume");
    await expect(setVolume(bar.api(), 50)).rejects.toThrow("The volume is 10, not 50");
  });

  it("sends the switch position", async () => {
    bar.on("POST input");
    await setMode(bar.api(), "apps");
    expect(bar.calls()).toEqual(["POST input?key=apps"]);
  });

  it("validates typed numbers", () => {
    expect([parsePercent("0"), parsePercent(" 100% "), parseMinutes("90")]).toEqual([0, 100, 90]);
    for (const text of ["", "101", "-1", "5.5", "abc"]) expect(() => parsePercent(text)).toThrow();
    for (const text of ["", "0", "1441", "1.5"]) expect(() => parseMinutes(text)).toThrow();
  });
});

describe("timer", () => {
  it("starts a profile that is saved on the device", async () => {
    await startProfile(bar.api(), "busy");
    expect(timer.snapshot).toMatchObject({
      type: "INTERVAL",
      card_id: "profile",
      current_interval: 0,
      current_interval_time_left_ms: 1_200_000,
      interval_settings: interval,
    });
  });

  it("starts a session with and without an end", async () => {
    await startSession(bar.api(), 25);
    expect(timer.snapshot).toMatchObject({ type: "SIMPLE", time_left_ms: 1_500_000, busy_bar_settings: look });
    await startSession(bar.api());
    expect(timer.snapshot.type).toBe("INFINITE");
  });

  it("keeps the remaining time when it pauses", async () => {
    await startSession(bar.api(), 10);
    timer = { ...timer, snapshot_timestamp_ms: Date.now() - 60_000 };
    await setPaused(bar.api(), true);
    expect(getTimeLeft(timer)).toBeGreaterThan(538_000);
    expect(getTimeLeft(timer)).toBeLessThanOrEqual(540_000);
    expect(describeTimer(timer)).toBe("Paused, 9:00 Left");
  });

  it("stops, and refuses to pause when nothing is active", async () => {
    await startSession(bar.api());
    await stopTimer(bar.api());
    expect(timer.snapshot.type).toBe("NOT_STARTED");
    await expect(setPaused(bar.api(), true)).rejects.toThrow("No timer is active");
  });
});

describe("dashboard and connection test", () => {
  it.each([
    ["00d 00h 01m 00s", "1m"],
    ["01d 03h 07m 44s", "1d 3h 7m"],
    ["01d 25h 07m 44s", "1d 1h 7m"],
    ["unknown", "unknown"],
  ])("formats the uptime %s", (uptime, expected) => {
    expect(formatUptime(uptime)).toBe(expected);
  });

  it("shows the values that loaded when other endpoints fail", async () => {
    bar
      .on("GET status", { body: status })
      .on("GET audio/volume", { body: { volume: 30 } })
      .on("GET apps/running", { status: 404, raw: "<html></html>" })
      .on("GET screen", { raw: Buffer.alloc(3456).toString("base64") });
    const dashboard = await getDashboard(bar.api());
    expect(dashboard.volume).toEqual({ ok: true, value: 30 });
    expect(dashboard.screen.ok).toBe(true);
    expect(dashboard.runningApp).toMatchObject({ ok: false, error: { kind: "unsupported" } });
    expect(dashboard.brightness.ok).toBe(false);
  });

  it("separates a rejected password from an unreachable device", async () => {
    bar
      .on("GET version", { body: { api_semver: "27.15.0" } })
      .on("GET status", { status: 403, body: { error: "Forbidden" } });
    const report = await testConnection(bar.api({ password: "Wrong123" }));
    expect(report.reachable).toEqual({
      ok: true,
      value: { apiVersion: "27.15.0", supported: true, appsSupported: false },
    });
    expect(report.access).toMatchObject({ ok: false, error: { kind: "auth" } });

    bar.on("GET version", { status: 500 });
    await expect(testConnection(bar.api())).resolves.toMatchObject({ reachable: { ok: false }, access: null });
  });
});
