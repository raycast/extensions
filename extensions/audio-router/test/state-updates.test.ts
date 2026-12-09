import assert from "node:assert/strict";
import { test } from "node:test";

import type { Device, State } from "../src/api.ts";
import {
  findRule,
  volumeBar,
  volumeChange,
  withChanges,
  withSystemVolume,
  formatVolume,
  stepVolume,
  withoutRule,
  withRule,
} from "../src/state-updates.ts";

const earpods: Device = { uid: "earpods-uid", name: "EarPods", transport: "usb", isDefault: false };
const speakers: Device = { uid: "BuiltInSpeakerDevice", name: "MacBook Pro Speakers", transport: "built-in", isDefault: true };

const state: State = {
  version: "0.1.0",
  permission: "granted",
  devices: [earpods, speakers],
  apps: [],
  rules: [
    {
      bundleId: "com.apple.Safari",
      appName: "Safari",
      deviceUID: "earpods-uid",
      followsSystemDefault: false,
      deviceName: "EarPods",
      volume: 0.4,
      muted: true,
      status: "active",
    },
  ],
};

test("withRule adds a pending rule in the helper's order", () => {
  const next = withRule(state, "com.apple.Music", "Music", earpods);
  assert.deepEqual(
    next.rules.map((r) => [r.appName, r.status]),
    [
      ["Music", "pending"],
      ["Safari", "active"],
    ],
  );
  assert.equal(next.rules[0].deviceName, "EarPods");
  assert.equal(next.rules[0].volume, 1, "a new rule starts at 100%");
  assert.equal(state.rules.length, 1, "the input state is not modified");
});

test("withRule replaces the device of an existing rule, whatever the spelling", () => {
  const next = withRule(state, "COM.APPLE.SAFARI", "", speakers);
  assert.equal(next.rules.length, 1);
  assert.deepEqual(next.rules[0], {
    bundleId: "com.apple.Safari", // saved spelling kept
    appName: "Safari", // empty name falls back to the saved one
    deviceUID: "BuiltInSpeakerDevice",
    followsSystemDefault: false,
    deviceName: "MacBook Pro Speakers",
    volume: 0.4, // volume and mute kept, as the helper does
    muted: true,
    status: "pending",
  });
});

test("withRule to the system default follows it: no deviceUID, the current default's name", () => {
  const next = withRule(state, "com.apple.Safari", "Safari", "system-default");
  assert.deepEqual(next.rules[0], {
    bundleId: "com.apple.Safari",
    appName: "Safari",
    followsSystemDefault: true,
    deviceName: "MacBook Pro Speakers", // the default in this state
    volume: 0.4,
    muted: true,
    status: "pending",
  });
  assert.ok(!("deviceUID" in next.rules[0]), "left out, as the helper does");
});

test("withoutRule removes the rule, and is a no-op without one", () => {
  assert.equal(withoutRule(state, "com.apple.safari").rules.length, 0);
  assert.equal(withoutRule(state, "com.apple.Music"), state);
});

test("findRule matches case-insensitively", () => {
  assert.equal(findRule(state, "COM.APPLE.SAFARI")?.appName, "Safari");
  assert.equal(findRule(state, "com.apple.Music"), undefined);
});

test("withChanges changes only what it's given, and is a no-op without a rule", () => {
  const next = withChanges(state, "COM.APPLE.SAFARI", { volume: 0.75 });
  assert.deepEqual(next.rules[0], { ...state.rules[0], volume: 0.75 });
  assert.equal(state.rules[0].volume, 0.4, "the input state is not modified");
  assert.deepEqual(withChanges(state, "com.apple.Safari", { muted: false }).rules[0], { ...state.rules[0], muted: false });
  assert.equal(withChanges(state, "com.apple.Music", { volume: 0.5 }), state);
});

test("withRule gives a new rule full volume, unmuted", () => {
  const next = withRule(state, "com.apple.Music", "Music", "system-default");
  const music = next.rules.find((r) => r.bundleId === "com.apple.Music");
  assert.equal(music?.volume, 1);
  assert.equal(music?.muted, false);
});

test("stepVolume moves to the next multiple of 10%, within 0…100%", () => {
  const cases: [number, "up" | "down", number][] = [
    [0.4, "up", 0.5],
    [0.4, "down", 0.3],
    [0.25, "up", 0.3],
    [0.25, "down", 0.2],
    [0.07, "up", 0.1],
    [0.07, "down", 0],
    [1, "up", 1],
    [0, "down", 0],
    [0.1 + 0.2, "up", 0.4], // 0.30000000000000004 is 30%
  ];
  for (const [volume, direction, expected] of cases) {
    assert.equal(stepVolume(volume, direction), expected, `${volume} ${direction}`);
  }
});

test("formatVolume rounds to whole percents", () => {
  assert.equal(formatVolume(0.4), "40%");
  assert.equal(formatVolume(1), "100%");
  assert.equal(formatVolume(0.125), "13%");
});

test("withSystemVolume changes only what it's given, and is a no-op without a default output", () => {
  const withSystem = { ...state, systemVolume: { deviceUID: "spk", deviceName: "Speakers", volume: 0.5, muted: true } };
  assert.deepEqual(withSystemVolume(withSystem, { volume: 0.3 }).systemVolume, { ...withSystem.systemVolume, volume: 0.3 });
  assert.equal(withSystemVolume(state, { muted: true }), state);
});

test("volumeBar fills the nearest number of segments", () => {
  assert.equal(volumeBar(0.6), "▰▰▰▰▰▰▱▱▱▱");
  assert.equal(volumeBar(0), "▱▱▱▱▱▱▱▱▱▱");
  assert.equal(volumeBar(1), "▰▰▰▰▰▰▰▰▰▰");
  assert.equal(volumeBar(0.04), "▱▱▱▱▱▱▱▱▱▱");
  assert.equal(volumeBar(0.06), "▰▱▱▱▱▱▱▱▱▱");
});

test("volumeChange: already there, a plain change, or a change that also unmutes", () => {
  assert.deepEqual(volumeChange("Music", { volume: 1, muted: false }, 1), { already: "Music is already at 100%" });
  assert.deepEqual(volumeChange("Music", { volume: 0.4, muted: false }, 0.3), {
    changes: { volume: 0.3 },
    message: "Music: 30%",
  });
  // Muted: even the same volume is a change (it unmutes).
  assert.deepEqual(volumeChange("Music", { volume: 0.4, muted: true }, 0.4), {
    changes: { volume: 0.4, muted: false },
    message: "Music: 40%, unmuted",
  });
});
