import { describe, expect, it } from "vitest";
import { defaultPreferences, mocks } from "../../test/raycast-api";
import { auditOptions, outdatedOptions, parseJobs, readPreferences, upgradeOptions } from "./preferences";

const env = { PATH: "/bin", MISE_YES: "1", NO_COLOR: "1" } as const;
const mise = (version?: string) => ({ path: "/bin/sh", env, version: version ? { version } : undefined });

describe("parseJobs", () => {
  it("accepts a positive integer and nothing else", () => {
    expect(parseJobs("4")).toBe(4);
    expect(parseJobs(" 8 ")).toBe(8);
    expect(parseJobs("")).toBeUndefined();
    expect(parseJobs(undefined)).toBeUndefined();
    expect(parseJobs("0")).toBeUndefined();
    expect(parseJobs("-2")).toBeUndefined();
    expect(parseJobs("2.5")).toBeUndefined();
    expect(parseJobs("eight")).toBeUndefined();
  });
});

describe("auditOptions", () => {
  it("audits inactive installs only with the preference on and mise 2026.12.19, which added audit --inactive", () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, includeInactive: true });
    const on = readPreferences();
    for (const version of ["2026.12.19", "2026.12.21", "2027.1.0"]) {
      expect(auditOptions(on, mise(version)), version).toEqual({ inactive: true });
    }
    for (const version of ["2026.12.18", "2026.11.12", undefined]) {
      expect(auditOptions(on, mise(version)), version).toEqual({ inactive: false });
    }
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, includeInactive: false });
    expect(auditOptions(readPreferences(), mise("2026.12.21"))).toEqual({ inactive: false });
  });
});

describe("readPreferences", () => {
  it("parses jobs to a number and passes the checkboxes through", () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, jobs: "4", upgradeBump: true });
    const prefs = readPreferences();
    expect(prefs.jobs).toBe(4);
    expect(prefs.upgradeBump).toBe(true);
    expect(prefs.includeInactive).toBe(false);
    expect(prefs.misePath).toBe("/bin/sh");
  });

  it("maps the upgrade and outdated preferences onto mise flags", () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, includeInactive: true, jobs: "2" });
    const prefs = readPreferences();
    expect(upgradeOptions(prefs, mise())).toEqual({ global: false, bump: false, inactive: false, jobs: 2 });
    expect(outdatedOptions(prefs, mise())).toEqual({ global: false, bump: false, inactive: true });
  });

  it("scopes outdated and upgrade to the global config from mise 2026.10.7, which added --global", () => {
    const prefs = readPreferences();
    for (const version of ["2026.10.7", "2026.10.15", "2026.11.0"]) {
      expect(upgradeOptions(prefs, mise(version)).global, version).toBe(true);
      expect(outdatedOptions(prefs, mise(version)).global, version).toBe(true);
    }
    for (const version of ["2026.10.6", "2025.12.0", undefined]) {
      expect(upgradeOptions(prefs, mise(version)).global, version).toBe(false);
      expect(outdatedOptions(prefs, mise(version)).global, version).toBe(false);
    }
  });

  it("separates global range bumps from inactive installs", () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, includeInactive: true, upgradeBump: true });
    const prefs = readPreferences();
    expect(upgradeOptions(prefs, mise("2026.11.0"))).toMatchObject({ global: true, inactive: false, bump: true });
    expect(upgradeOptions(prefs, mise("2026.11.0"), true)).toMatchObject({
      global: false,
      inactive: true,
      bump: false,
    });
    expect(outdatedOptions(prefs, mise("2026.11.0"))).toMatchObject({ global: true, inactive: true });
  });
});
