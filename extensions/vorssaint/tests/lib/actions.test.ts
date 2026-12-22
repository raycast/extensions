import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  KEEP_AWAKE_ACTION,
  planAction,
  VorssaintAction,
} from "../../src/lib/actions";
import { parseShortcut } from "../../src/lib/shortcuts";

const COLOR_PICKER = ACTIONS.find((action) => action.id === "colorPicker")!;
const CLEANING_MODE = ACTIONS.find((action) => action.id === "cleaningMode")!;
const COMMAND_BAR = ACTIONS.find((action) => action.id === "commandBar")!;

describe("action catalog", () => {
  it("has unique identifiers", () => {
    const ids = ACTIONS.map((action) => action.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives every action a link, a shortcut, or both", () => {
    for (const action of ACTIONS) {
      expect(Boolean(action.rowId || action.shortcut), action.id).toBe(true);
    }
  });

  it("only lists default shortcuts that parse", () => {
    for (const action of ACTIONS) {
      if (!action.shortcut) continue;
      expect(parseShortcut(action.shortcut.default), action.id).toBeDefined();
    }
  });
});

describe("planAction without link support", () => {
  it("presses the default shortcut when none was recorded", () => {
    const plan = planAction(KEEP_AWAKE_ACTION, {
      defaults: { "featureAvailable.keepAwake": true },
      deepLinks: false,
    });
    expect(plan).toEqual({
      channel: "shortcut",
      shortcut: { keyCode: 40, modifiers: ["control", "option", "command"] },
    });
  });

  it("presses the shortcut the user recorded", () => {
    const plan = planAction(KEEP_AWAKE_ACTION, {
      defaults: {
        "featureAvailable.keepAwake": true,
        keepAwakeShortcut: "option+command:46",
      },
      deepLinks: false,
    });
    expect(plan).toEqual({
      channel: "shortcut",
      shortcut: { keyCode: 46, modifiers: ["option", "command"] },
    });
  });

  it("falls back to the default when the stored value is unreadable", () => {
    const plan = planAction(KEEP_AWAKE_ACTION, {
      defaults: { "featureAvailable.keepAwake": true, keepAwakeShortcut: "??" },
      deepLinks: false,
    });
    expect(plan.channel).toBe("shortcut");
  });

  it("reports a feature that is not installed", () => {
    const plan = planAction(KEEP_AWAKE_ACTION, {
      defaults: { "featureAvailable.keepAwake": false },
      deepLinks: false,
    });
    expect(plan).toMatchObject({ channel: "unavailable", reason: "feature-off" });
  });

  it("treats a missing feature key as not installed", () => {
    const plan = planAction(KEEP_AWAKE_ACTION, { defaults: {}, deepLinks: false });
    expect(plan).toMatchObject({ channel: "unavailable", reason: "feature-off" });
  });

  it("reports a shortcut that is off by default", () => {
    const plan = planAction(COLOR_PICKER, {
      defaults: { "featureAvailable.colorPicker": true },
      deepLinks: false,
    });
    expect(plan).toMatchObject({ channel: "unavailable", reason: "shortcut-off" });
  });

  it("uses a shortcut the user switched on", () => {
    const plan = planAction(COLOR_PICKER, {
      defaults: {
        "featureAvailable.colorPicker": true,
        colorPickerShortcutEnabled: true,
      },
      deepLinks: false,
    });
    expect(plan.channel).toBe("shortcut");
  });

  it("reports a shortcut the user switched off", () => {
    const plan = planAction(KEEP_AWAKE_ACTION, {
      defaults: { "featureAvailable.keepAwake": true, hotkeyEnabled: false },
      deepLinks: false,
    });
    expect(plan).toMatchObject({ channel: "unavailable", reason: "shortcut-off" });
  });

  it("reports a shortcut the user removed", () => {
    const plan = planAction(KEEP_AWAKE_ACTION, {
      defaults: { "featureAvailable.keepAwake": true, keepAwakeShortcut: "none" },
      deepLinks: false,
    });
    expect(plan).toMatchObject({
      channel: "unavailable",
      reason: "shortcut-cleared",
    });
  });

  it("reports a link-only action as needing a newer app", () => {
    const plan = planAction(CLEANING_MODE, {
      defaults: { "featureAvailable.cleaningMode": true },
      deepLinks: false,
    });
    expect(plan).toMatchObject({ channel: "unavailable", reason: "needs-links" });
  });
});

describe("planAction with link support", () => {
  const installed = {
    "featureAvailable.keepAwake": true,
    "featureAvailable.cleaningMode": true,
    "featureAvailable.commandBar": true,
  };

  it("prefers the link over a working shortcut", () => {
    expect(
      planAction(KEEP_AWAKE_ACTION, { defaults: installed, deepLinks: true }),
    ).toEqual({ channel: "link", url: "vorssaint://run/action.keepAwake" });
  });

  it("runs a link-only action", () => {
    expect(
      planAction(CLEANING_MODE, { defaults: installed, deepLinks: true }),
    ).toEqual({ channel: "link", url: "vorssaint://run/action.cleaningMode" });
  });

  it("falls back to the shortcut while the Command Bar is not installed", () => {
    const plan = planAction(KEEP_AWAKE_ACTION, {
      defaults: { ...installed, "featureAvailable.commandBar": false },
      deepLinks: true,
    });
    expect(plan.channel).toBe("shortcut");
  });

  it("explains that links need the Command Bar", () => {
    const plan = planAction(CLEANING_MODE, {
      defaults: { ...installed, "featureAvailable.commandBar": false },
      deepLinks: true,
    });
    expect(plan).toMatchObject({
      channel: "unavailable",
      reason: "command-bar-off",
    });
  });

  it("still checks the action's own feature", () => {
    const plan = planAction(KEEP_AWAKE_ACTION, {
      defaults: { ...installed, "featureAvailable.keepAwake": false },
      deepLinks: true,
    });
    expect(plan).toMatchObject({ channel: "unavailable", reason: "feature-off" });
  });

  it("uses the shortcut for an action that has no row", () => {
    const plan = planAction(COMMAND_BAR, {
      defaults: { ...installed, commandBarShortcutEnabled: true },
      deepLinks: true,
    });
    expect(plan).toEqual({
      channel: "shortcut",
      shortcut: { keyCode: 49, modifiers: ["option"] },
    });
  });

  it("encodes a row identifier so it cannot change the link", () => {
    const odd: VorssaintAction = {
      id: "odd",
      title: "Odd",
      feature: "keepAwake",
      rowId: "action.x?v=9/../y",
    };
    expect(planAction(odd, { defaults: installed, deepLinks: true })).toEqual({
      channel: "link",
      url: "vorssaint://run/action.x%3Fv%3D9%2F..%2Fy",
    });
  });
});
