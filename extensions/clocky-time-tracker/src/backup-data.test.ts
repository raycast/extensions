import { readFile, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readBackup, restoreBackup, snapshot, validateBackup, writeBackup } from "./backup-data";
import { getAccount, getSessions, getWorkCalendar, setLeave, withDataLock } from "./storage";

const store = vi.hoisted(() => ({ supportPath: "", values: new Map<string, string>(), fail: "", weekly: "40" }));
vi.mock("@raycast/api", () => ({
  environment: store,
  getPreferenceValues: () => ({ targetWeeklyHours: store.weekly, workDaysPerWeek: "5" }),
  LocalStorage: {
    getItem: async (key: string) => store.values.get(key),
    setItem: async (key: string, value: string) => {
      if (key === store.fail) throw new Error("Write failed");
      store.values.set(key, value);
    },
  },
}));

const closed = {
  id: "session",
  start: "2025-05-01T07:00:00.000Z",
  end: "2025-05-01T16:00:00.000Z",
  pauses: [{ start: "2025-05-01T11:00:00.000Z", end: "2025-05-01T11:30:00.000Z" }],
};
let folder: string;

describe("Backup and restore", () => {
  beforeEach(async () => {
    store.values.clear();
    store.weekly = "40";
    store.fail = "";
    folder = await mkdtemp(join(tmpdir(), "clocky-test-"));
    store.supportPath = folder;
    await withDataLock(({ saveSessions }) => saveSessions([closed]));
    await setLeave("2025-05-02", "Vacation");
    await withDataLock(({ savePlans }) =>
      savePlans([{ from: "2025-04-01", region: "BW", minutes: [480, 480, 480, 480, 360, 0, 0] }]),
    );
    await withDataLock(({ saveAccount }) =>
      saveAccount({
        start: "2025-05-01",
        openingMs: 1800000,
        adjustments: [{ id: "1", date: "2025-05-01", kind: "Payout", amountMs: -1800000, note: "May" }],
      }),
    );
  });
  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it("writes a private file, validates a round trip and preserves a recovery copy", async () => {
    const backup = await snapshot();
    const file = await writeBackup(folder, backup);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    await expect(writeBackup(folder, backup)).rejects.toThrow();
    const parsed = await readBackup(file);
    expect(parsed).toEqual(backup);
    await withDataLock(({ saveSessions }) => saveSessions([]));
    await setLeave("2025-05-02");
    await withDataLock(({ savePlans }) => savePlans([]));
    store.weekly = "30";
    const safety = await restoreBackup(parsed, folder);
    expect((await readBackup(safety)).sessions).toEqual([]);
    expect(await getSessions()).toEqual([closed]);
    expect(await getWorkCalendar()).toEqual(backup.calendar);
    expect(await getAccount()).toEqual(backup.account);
    await withDataLock(({ saveSessions }) => saveSessions([]));
    expect(await getSessions()).toEqual([]);
    store.weekly = "35";
    expect((await getWorkCalendar()).schedule.targetHours).toBe(7);
  });

  it("stops an active pause only in the file and blocks a restore over live work", async () => {
    const backup = await snapshot();
    await withDataLock(({ saveSessions }) =>
      saveSessions([{ id: "open", start: closed.start, pauses: [{ start: closed.pauses[0].start }] }]),
    );
    const current = await snapshot();
    expect(current.sessions[0].end).toBe(current.createdAt);
    expect(current.sessions[0].pauses?.[0].end).toBe(current.createdAt);
    await expect(restoreBackup(backup, folder)).rejects.toThrow("Clock out");
    expect((await getSessions())[0].end).toBeUndefined();
  });

  it("keeps all live records if writing a later key fails", async () => {
    const backup = await snapshot();
    await withDataLock(({ saveSessions }) => saveSessions([]));
    await setLeave("2025-05-02", "Sick Day");
    store.fail = "alternate.clocky.overtime";
    await expect(restoreBackup(backup, folder)).rejects.toThrow("Write failed");
    expect(await getSessions()).toEqual([]);
    expect((await getWorkCalendar()).leave["2025-05-02"]).toBe("Sick Day");
  });

  it("can recover from damaged storage and keeps a separate raw copy", async () => {
    const backup = await snapshot();
    store.values.set("clocky.sessions", "[");
    const file = await restoreBackup(backup, folder);
    expect(JSON.parse(await readFile(file, "utf8")).raw["clocky.sessions"]).toBe("[");
    expect(await getSessions()).toEqual([closed]);
  });

  it("does not switch storage if the recovery file cannot be saved", async () => {
    const backup = await snapshot();
    await withDataLock(({ saveSessions }) => saveSessions([]));
    await expect(restoreBackup(backup, join(folder, "missing"))).rejects.toThrow();
    expect(await getSessions()).toEqual([]);
  });

  it("restores twice and clears absent account data", async () => {
    const backup = await snapshot();
    await restoreBackup({ ...backup, account: null }, folder);
    expect(await getAccount()).toBeUndefined();
    await restoreBackup(backup, folder);
    expect(await getAccount()).toEqual(backup.account);
  });

  it("rejects malformed, overlapping and inconsistent data before replacing records", async () => {
    const backup = await snapshot();
    const file = join(folder, "invalid.json");
    await writeFile(file, "[");
    await expect(readBackup(file)).rejects.toThrow("JSON");
    for (const patch of [
      { version: 2 },
      { sessions: [closed, closed] },
      { sessions: [closed, { ...closed, id: "other" }] },
      { sessions: [{ ...closed, pauses: [...closed.pauses, ...closed.pauses] }] },
      { sessions: [{ ...closed, pauses: [{ start: closed.start, end: "2025-05-02T00:00:00Z" }] }] },
      { calendar: { ...backup.calendar, plans: [{ from: "2026-02-29", region: "BW" }] } },
      { calendar: { ...backup.calendar, plans: [{ from: "2026-02-28", region: "XX" }] } },
      { calendar: { ...backup.calendar, plans: [{ from: "2026-02-28", region: "BW", minutes: [60] }] } },
      { account: { ...backup.account, start: "2025-05-02" } },
    ])
      expect(() => validateBackup({ ...backup, ...patch })).toThrow();
    expect(await getSessions()).toEqual([closed]);
  });
});
