import { describe, expect, it } from "vitest";
import { pinnedTooltip, summarizeBrew } from "./widget-summary";
import type { OutdatedCask, OutdatedFormula, OutdatedResults } from "../types";
import type { Service } from "./services";

const formula = (name: string, pinned = false) =>
  ({ name, current_version: "2", installed_versions: ["1"], pinned }) as OutdatedFormula;
const cask = (name: string, pinned = false) =>
  ({ name, token: name, current_version: "2", installed_versions: ["1"], pinned }) as OutdatedCask;
const service = (name: string, status: string) => ({ name, status, user: null, file: "", exit_code: null }) as Service;

describe("summarizeBrew", () => {
  const outdated: OutdatedResults = {
    formulae: [formula("wget"), formula("node", true)],
    casks: [cask("firefox"), cask("zoom", true), cask("slack")],
  };

  it("counts every outdated package Show Upgrades lists, pinned ones included", () => {
    const summary = summarizeBrew(outdated, [], 42);
    expect(summary).toMatchObject({ formulae: 2, pinnedFormulae: 1, casks: 3, pinnedCasks: 1, checkedAt: 42 });
  });

  it("counts started and scheduled services as running, as the services commands do", () => {
    const services = [
      service("postgresql@17", "started"),
      service("cron-job", "scheduled"),
      service("redis", "stopped"),
      service("nginx", "error"),
      service("dnsmasq", "none"),
    ];
    expect(summarizeBrew(outdated, services, 0).services).toEqual({ running: 2, total: 5 });
  });

  it("leaves services out when the list could not be read or is empty", () => {
    expect(summarizeBrew(outdated, undefined, 0).services).toBeUndefined();
    expect(summarizeBrew(outdated, [], 0).services).toBeUndefined();
  });

  it("reads zero for an up-to-date Homebrew", () => {
    expect(summarizeBrew({ formulae: [], casks: [] }, undefined, 0)).toMatchObject({ formulae: 0, casks: 0 });
  });
});

describe("pinnedTooltip", () => {
  it("names the pinned count only when there is one", () => {
    expect(pinnedTooltip(0)).toBeUndefined();
    expect(pinnedTooltip(2)).toBe("2 pinned");
  });
});
