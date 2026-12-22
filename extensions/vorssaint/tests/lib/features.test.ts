import { describe, expect, it } from "vitest";
import {
  featureTitle,
  isFeatureAvailable,
  listFeatures,
} from "../../src/lib/features";

describe("featureTitle", () => {
  it.each([
    ["keepAwake", "Keep Awake"],
    ["dockPreview", "Dock Preview"],
    ["monitorCPU", "CPU Monitor"],
    ["screenOCR", "Screen Text Recognition"],
    ["notch", "Dynamic Island"],
    ["notchLiveEqualizer", "Island Live Equalizer"],
    ["urlCleaner", "URL Cleaner"],
    ["somethingNew2", "Something New2"],
  ])("%s → %s", (id, title) => {
    expect(featureTitle(id)).toBe(title);
  });
});

describe("listFeatures", () => {
  it("lists features in hub order with their state", () => {
    const features = listFeatures({
      "featureAvailable.monitorCPU": true,
      "featureAvailable.keepAwake": true,
      "featureAvailable.switcher": false,
      hasOnboarded: true,
    });
    expect(features).toEqual([
      { id: "switcher", title: "App Switcher", group: "windowsDock", available: false },
      { id: "keepAwake", title: "Keep Awake", group: "energyDisplay", available: true },
      { id: "monitorCPU", title: "CPU Monitor", group: "monitor", available: true },
    ]);
  });

  it("keeps a feature it does not know, under Other", () => {
    expect(listFeatures({ "featureAvailable.timeMachine": true })).toEqual([
      { id: "timeMachine", title: "Time Machine", group: "other", available: true },
    ]);
  });

  it("skips values that are not booleans and empty identifiers", () => {
    expect(
      listFeatures({
        "featureAvailable.mixer": "yes",
        "featureAvailable.": true,
        "featureAvailable.shelf": 1,
      }),
    ).toEqual([]);
  });

  it("returns nothing when no settings were saved", () => {
    expect(listFeatures({})).toEqual([]);
  });
});

describe("isFeatureAvailable", () => {
  it("is true only for a stored true", () => {
    const defaults = {
      "featureAvailable.a": true,
      "featureAvailable.b": false,
      "featureAvailable.c": "true",
    };
    expect(isFeatureAvailable(defaults, "a")).toBe(true);
    expect(isFeatureAvailable(defaults, "b")).toBe(false);
    expect(isFeatureAvailable(defaults, "c")).toBe(false);
    expect(isFeatureAvailable(defaults, "missing")).toBe(false);
  });
});
