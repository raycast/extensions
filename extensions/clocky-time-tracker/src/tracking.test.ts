import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import command from "./automatic-tracking";
import { readIdleTime } from "./activity";
import { restoreBackup, snapshot } from "./backup-data";
import { getBalance } from "./balance";
import {
  getSessions,
  getTrackingSettings,
  getTrackingState,
  getWorkCalendar,
  saveTrackingSettings,
  setLeave,
  withDataLock,
} from "./storage";
import {
  clockOut,
  menuAction,
  loadStatus,
  menuTitle,
  trackingActions,
  trackingStatus,
  configureTracking,
} from "./tracking";
import { getDaySummary } from "./utils";

const values = vi.hoisted(() => new Map<string, string>());
const api = vi.hoisted(() => ({
  environment: { launchType: "background", supportPath: "" },
  LaunchType: { Background: "background", UserInitiated: "user" },
  showHUD: vi.fn(),
  showFailureToast: vi.fn(),
  beforeWrite: vi.fn<(key: string) => Promise<void>>(),
  launchCommand: vi.fn(),
}));
vi.mock("@raycast/api", () => ({
  ...api,
  getPreferenceValues: () => ({ automaticTrackingWindow: "07:00-19:00" }),
  LocalStorage: {
    getItem: async (key: string) => values.get(key),
    setItem: async (key: string, value: string) => {
      await api.beforeWrite(key);
      values.set(key, value);
    },
  },
}));
vi.mock("@raycast/utils", () => ({ showFailureToast: api.showFailureToast }));
vi.mock("./activity", () => ({ readIdleTime: vi.fn() }));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const minute = 60_000;
const at = (t: number, day = 7) => new Date(2026, 8, day, 0, t);
async function tick(t: number, idle = 0, day = 7) {
  vi.setSystemTime(at(t, day));
  vi.mocked(readIdleTime).mockResolvedValue(idle * minute);
  await command();
  return { sessions: await getSessions(), now: new Date() };
}

describe("Automatic Tracking across independent launches", () => {
  beforeEach(async () => {
    values.clear();
    api.environment.launchType = "background";
    api.environment.supportPath = await mkdtemp(join(tmpdir(), "clocky-tracking-"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.clearAllMocks();
    await saveTrackingSettings({ enabled: true });
  });
  afterEach(async () => {
    api.beforeWrite.mockReset();
    vi.useRealTimers();
    await rm(api.environment.supportPath, { recursive: true, force: true });
  });

  it("tracks a whole day, a lunch break and overtime with no manual actions", async () => {
    for (let t = 480; t <= 720; t++) await tick(t);
    const beforeLunch = await getSessions();
    expect(beforeLunch[0].lastActivity).toBe(at(720).toISOString());
    for (let t = 721; t < 750; t++) await tick(t, t - 720);
    for (let t = 750; t <= 1035; t++) await tick(t);
    const evening = await tick(1095, 60);
    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      automatic: true,
      start: at(480).toISOString(),
      end: at(1035).toISOString(),
      pauses: [{ start: at(720).toISOString(), end: at(750).toISOString(), automatic: true }],
    });
    expect(sessions[0].lastActivity).toBeUndefined();
    const account = { openingMs: 0, start: "2026-09-07", adjustments: [] };
    expect(getBalance(sessions, await getWorkCalendar(), account, evening.now).balance).toBe(45 * minute);
    expect((await snapshot()).sessions).toEqual(sessions);
    await tick(1100);
    expect((await tick(1101)).sessions).toHaveLength(1);
  });

  it("keeps running after a manual pause is explicitly resumed, and honors clock-out until tomorrow", async () => {
    await tick(480);
    const {
      sessions: [active],
    } = await tick(481);
    await menuAction("pause", active.id);
    await tick(482);
    await tick(483);
    expect((await getSessions())[0].pauses?.[0].end).toBeUndefined();
    await menuAction("pause", active.id);
    await tick(484);
    await menuAction("finish", active.id);
    expect((await getTrackingSettings()).stoppedOn).toBe("2026-09-07");
    await tick(485);
    expect((await tick(486)).sessions).toHaveLength(1);
    await tick(480, 0, 8);
    expect((await tick(481, 0, 8)).sessions).toHaveLength(2);
  });

  it("can count a meeting as work directly from the menu", async () => {
    await tick(480);
    await tick(481);
    const {
      sessions: [active],
    } = await tick(496, 15);
    expect(active.pauses).toHaveLength(1);
    await menuAction("countBreak", active.id);
    const { sessions, now } = await tick(497);
    expect(getDaySummary(sessions, now, now.toISOString()).totals.net).toBe(17 * minute);
    expect(sessions[0].pauses).toEqual([]);
  });

  it("does not sample input while disabled, after hours, on days off or when stopped", async () => {
    await saveTrackingSettings({ enabled: false });
    await tick(480);
    await saveTrackingSettings({ enabled: true });
    await tick(1190);
    await tick(480, 0, 12);
    await setLeave("2026-09-07", "Vacation");
    await tick(480);
    await saveTrackingSettings({ enabled: true, stoppedOn: "2026-09-08" });
    await tick(480, 0, 8);
    expect(readIdleTime).not.toHaveBeenCalled();
    expect(await getSessions()).toEqual([]);
  });

  it("does not rewrite session history every minute or continue after background refresh stops", async () => {
    await tick(480);
    await tick(481);
    const stored = values.get("clocky.sessions");
    await tick(482);
    expect(values.get("clocky.sessions")).toBe(stored);
    vi.setSystemTime(at(900));
    expect((await snapshot()).sessions[0].end).toBe(at(482).toISOString());
    const day = await tick(480, 0, 8);
    expect(day.sessions[0].end).toBe(at(482).toISOString());
    const next = await tick(481, 0, 8);
    expect(next.sessions[1].start).toBe(at(480, 8).toISOString());
  });

  it("keeps the existing gap reminder for manual work across launches", async () => {
    await saveTrackingSettings({ enabled: false });
    vi.setSystemTime(at(480));
    await loadStatus();
    await menuAction("start");
    vi.setSystemTime(at(481));
    await loadStatus();
    vi.setSystemTime(at(560));
    const afterSleep = await loadStatus();
    expect(afterSleep.state.pendingGap?.suggestedEndIso).toBe(at(481).toISOString());
    await menuAction("gap", afterSleep.sessions[0].id);
    expect((await loadStatus()).state.pendingGap).toBeUndefined();
    expect((await getSessions())[0].end).toBe(at(481).toISOString());
    expect(readIdleTime).not.toHaveBeenCalled();
  });

  it("waits for opt-in, keeps reactivation idempotent and runs silently without Status", async () => {
    values.clear();
    await tick(479);
    expect(values.size).toBe(0);
    expect(api.showHUD).not.toHaveBeenCalled();
    expect(readIdleTime).not.toHaveBeenCalled();
    api.environment.launchType = "user";
    await tick(480);
    await tick(481);
    expect((await getTrackingSettings()).enabled).toBe(true);
    expect(api.showHUD).toHaveBeenLastCalledWith("Automatic tracking · Tracking");
    api.environment.launchType = "background";
    await tick(482);
    expect(api.showHUD).toHaveBeenCalledTimes(2);
    expect((await getSessions())[0].start).toBe(at(480).toISOString());
    expect(values.has("clocky.reminders")).toBe(false);
  });

  it("keeps menu refreshes independent of the worker and exposes missing background refresh", async () => {
    await tick(480);
    const checkpoint = await getTrackingState();
    vi.setSystemTime(at(481));
    expect((await loadStatus()).status.stale).toBe(false);
    vi.setSystemTime(at(486));
    const status = (await loadStatus()).status;
    expect(status.stale).toBe(true);
    expect(await getTrackingState()).toEqual(checkpoint);
    expect(await getSessions()).toEqual([]);
    expect(readIdleTime).toHaveBeenCalledTimes(1);
    await trackingActions(status)[0].run();
    expect(api.launchCommand).toHaveBeenCalledWith({ name: "automatic-tracking", type: "user" });
  });

  it("can stop and resume from Today and disabling leaves manual sessions alone", async () => {
    const actions = async () =>
      trackingActions(trackingStatus(await getTrackingSettings(), await getTrackingState(), new Date()));
    await tick(480);
    await tick(481);
    await tick(482);
    await (await actions()).find((a) => a.title === "Stop for Today")!.run();
    expect((await getSessions())[0].end).toBe(at(482).toISOString());
    api.environment.launchType = "user";
    await tick(483);
    expect((await getTrackingSettings()).stoppedOn).toBe("2026-09-07");
    api.environment.launchType = "background";
    await (await actions()).find((a) => a.title === "Allow Automatic Tracking Today")!.run();
    await tick(484);
    await tick(485);
    await (await actions()).find((a) => a.title === "Disable Automatic Tracking")!.run();
    expect((await getSessions())[1].end).toBe(at(485).toISOString());
    await menuAction("start");
    await configureTracking({ enabled: true });
    await tick(486);
    await configureTracking({ enabled: false });
    expect((await getSessions())[2].end).toBeUndefined();
  });

  it("respects a stop during an activity check", async () => {
    await tick(480);
    vi.mocked(readIdleTime).mockImplementationOnce(async () => {
      await configureTracking({ enabled: false });
      return 0;
    });
    await tick(481);
    expect(await getSessions()).toEqual([]);
    expect((await getTrackingState()).candidateIso).toBeUndefined();
  });

  it("reports failed activation and failed checks without announcing success", async () => {
    api.environment.launchType = "user";
    values.clear();
    api.beforeWrite.mockRejectedValueOnce(new Error("Cannot save"));
    await tick(480);
    expect((await getTrackingSettings()).enabled).toBe(false);
    expect(api.showFailureToast).toHaveBeenCalledWith(expect.any(Error), {
      title: "Could not enable automatic tracking",
    });
    values.set("clocky.sessions", "[");
    await command();
    expect(api.showFailureToast).toHaveBeenLastCalledWith(expect.any(Error), {
      title: "Tracking is enabled but the activity check failed",
    });
    expect(api.showHUD).not.toHaveBeenCalled();
    api.environment.launchType = "background";
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await command();
      expect(log).toHaveBeenCalledOnce();
      expect(api.showFailureToast).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  });

  it("serializes clock-out with a background save already in progress", async () => {
    await tick(480);
    const {
      sessions: [active],
    } = await tick(481);
    const saving = deferred();
    const resume = deferred();
    api.beforeWrite.mockImplementationOnce(async (key) => {
      expect(key).toBe("clocky.sessions");
      saving.resolve();
      await resume.promise;
    });
    const pause = tick(495, 14);
    await saving.promise;
    const finish = clockOut(active.id);
    // Give the second command a chance to acquire the lock before the worker writes.
    await new Promise((resolve) => setTimeout(resolve, 50));
    resume.resolve();
    await Promise.all([pause, finish]);
    expect((await getSessions())[0].end).toBe(at(481).toISOString());
    expect((await getTrackingSettings()).stoppedOn).toBe("2026-09-07");
  });

  it("checks live work under the same lock as the recovery snapshot and replacement", async () => {
    vi.setSystemTime(at(480));
    const backup = await snapshot();
    const saving = deferred();
    const resume = deferred();
    const edit = withDataLock(async ({ saveSessions }) => {
      saving.resolve();
      await resume.promise;
      await saveSessions([{ id: "editing", start: at(480).toISOString() }]);
    });
    await saving.promise;
    const restore = restoreBackup(backup, api.environment.supportPath);
    const blocked = expect(restore).rejects.toThrow("Clock out");
    await new Promise((resolve) => setTimeout(resolve, 50));
    resume.resolve();
    await Promise.all([edit, blocked]);
    expect((await getSessions())[0].id).toBe("editing");
  });

  it("hides the time by default and only shows the requested figure", () => {
    expect(menuTitle(undefined, minute, minute)).toBeUndefined();
    expect(menuTitle("icon", minute, minute)).toBeUndefined();
    expect(menuTitle("worked", 120 * minute, -minute)).toBe("2h 00m");
    expect(menuTitle("overtime", 120 * minute, -minute)).toBe("-1m 00s");
    expect(menuTitle("overtime", minute)).toBeUndefined();
  });
});
