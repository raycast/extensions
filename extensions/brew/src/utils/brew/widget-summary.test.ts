import { describe, expect, it } from "vitest";
import {
  isSummaryFresh,
  packagesTooltip,
  parseSavedSummary,
  pinnedTooltip,
  readFailure,
  summarizeBrew,
  WIDGET_FRESH_FOR_MS,
} from "./widget-summary";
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

  it("keeps the earlier services count, with its date, only when the list could not be read", () => {
    const previous = summarizeBrew(outdated, [service("redis", "started")], 10);
    expect(summarizeBrew(outdated, undefined, 20, previous)).toMatchObject({
      services: { running: 1, total: 1 },
      servicesCheckedAt: 10,
      checkedAt: 20,
    });
    const empty = summarizeBrew(outdated, [], 20, previous);
    expect(empty.services).toBeUndefined();
    expect(empty.servicesCheckedAt).toBeUndefined();
  });

  it("keeps the date the services count was read when the list fails again", () => {
    const first = summarizeBrew(outdated, [service("redis", "started")], 10);
    const second = summarizeBrew(outdated, undefined, 20, first);
    expect(summarizeBrew(outdated, undefined, 30, second)).toMatchObject({
      services: { running: 1, total: 1 },
      servicesCheckedAt: 10,
    });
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

describe("packagesTooltip", () => {
  it("splits the total by kind, with the pinned count when there is one", () => {
    const summary = summarizeBrew({ formulae: [formula("wget"), formula("node", true)], casks: [cask("zoom")] }, [], 0);
    expect(packagesTooltip(summary)).toBe("2 formulae · 1 cask · 1 pinned");
    expect(packagesTooltip(summarizeBrew({ formulae: [formula("wget")], casks: [] }, [], 0))).toBe(
      "1 formula · 0 casks",
    );
  });
});

describe("parseSavedSummary", () => {
  it("reads back what the widget saves", () => {
    const saved = {
      greedy: true,
      brewPath: "",
      reusable: true,
      summary: summarizeBrew({ formulae: [], casks: [] }, undefined, 7),
    };
    expect(parseSavedSummary(JSON.stringify(saved))).toEqual(saved);
  });

  it("treats a missing or unreadable entry as none", () => {
    expect(parseSavedSummary(undefined)).toBeUndefined();
    expect(parseSavedSummary("{")).toBeUndefined();
    expect(parseSavedSummary('{"summary":{}}')).toBeUndefined();
    // Saved before the Homebrew installation was recorded.
    const withoutPath = {
      greedy: false,
      reusable: true,
      summary: summarizeBrew({ formulae: [], casks: [] }, undefined, 7),
    };
    expect(parseSavedSummary(JSON.stringify(withoutPath))).toBeUndefined();
  });

  it("treats an entry with counts that are not numbers as none", () => {
    const good = {
      greedy: false,
      brewPath: "",
      reusable: true,
      summary: summarizeBrew({ formulae: [], casks: [] }, [service("a", "started")], 7),
    };
    const bad = (summary: object) => JSON.stringify({ ...good, summary: { ...good.summary, ...summary } });
    expect(parseSavedSummary(JSON.stringify(good))).toEqual(good);
    expect(parseSavedSummary(bad({ formulae: "3" }))).toBeUndefined();
    expect(parseSavedSummary(bad({ casks: null }))).toBeUndefined();
    expect(parseSavedSummary(bad({ services: { running: 1 } }))).toBeUndefined();
    expect(parseSavedSummary(bad({ services: "1 of 2" }))).toBeUndefined();
  });
});

describe("isSummaryFresh", () => {
  const saved = {
    greedy: false,
    brewPath: "",
    reusable: true,
    summary: summarizeBrew({ formulae: [], casks: [] }, undefined, 1_000_000),
  };
  const context = { now: 1_000_000 + 60_000, greedy: false, brewPath: "" };

  it("reuses a read from the last few minutes", () => {
    expect(isSummaryFresh(saved, context)).toBe(true);
  });

  it("reads again once it is old, or from a clock set back", () => {
    expect(isSummaryFresh(saved, { ...context, now: 1_000_000 + WIDGET_FRESH_FOR_MS })).toBe(false);
    expect(isSummaryFresh(saved, { ...context, now: 999_000 })).toBe(false);
  });

  it("reads again when the greedy setting or Homebrew installation changed", () => {
    expect(isSummaryFresh(saved, { ...context, greedy: true })).toBe(false);
    expect(isSummaryFresh(saved, { ...context, brewPath: "/opt/custom/bin/brew" })).toBe(false);
  });

  it("reads again after a read that missed the services list", () => {
    expect(isSummaryFresh({ ...saved, reusable: false }, context)).toBe(false);
  });

  it("reads when nothing is saved", () => {
    expect(isSummaryFresh(undefined, context)).toBe(false);
  });

  it("reads again when Homebrew changed since the saved read started", () => {
    expect(isSummaryFresh(saved, { ...context, homebrewChangedAt: 1_000_001 })).toBe(false);
    expect(isSummaryFresh(saved, { ...context, homebrewChangedAt: 1_000_000 })).toBe(false);
    expect(isSummaryFresh(saved, { ...context, homebrewChangedAt: 999_999 })).toBe(true);
  });
});

describe("readFailure", () => {
  it("names a timed-out read so it is not taken for a cancellation", () => {
    const aborted = Object.assign(new Error("The operation was aborted"), { name: "AbortError" });
    const failure = readFailure(aborted, AbortSignal.abort()) as Error;
    expect(failure.name).toBe("Error");
    expect(failure.message).toBe("Homebrew took too long to answer");
    expect(failure.cause).toBe(aborted);
  });

  it("passes any other failure through", () => {
    const error = new SyntaxError("Unexpected token");
    expect(readFailure(error, new AbortController().signal)).toBe(error);
  });
});
