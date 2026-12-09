// Optimistic updates: how the list should look *before* the helper has answered, so a change shows up instantly.
// The helper's answer (and the refresh after it) replaces this guess with the real state a moment later.
//
// Pure functions on `State`, no Raycast imports, so `node --test` covers them (test/state-updates.test.ts).
// `import type` is erased entirely when Node strips types, so the extensionless path never has to resolve at runtime.

import type { Device, Rule, State } from "./api";

/** Where a rule sends its app: a fixed device, or whatever the system default is. */
export type Output = Device | "system-default";

/**
 * The state with `bundleId` routed to `output`: the rule is added, or its output replaced, marked "pending".
 * An existing rule keeps its volume (as on the helper); a new one starts at 100%.
 */
export function withRule(state: State, bundleId: string, appName: string, output: Output): State {
  const existing = findRule(state, bundleId);
  const device = output === "system-default" ? state.devices.find((d) => d.isDefault) : output;
  const rule: Rule = {
    bundleId: existing?.bundleId ?? bundleId, // keep the saved spelling, as the helper does
    appName: appName || existing?.appName,
    deviceUID: output === "system-default" ? undefined : output.uid,
    followsSystemDefault: output === "system-default",
    deviceName: device?.name,
    volume: existing?.volume ?? 1,
    muted: existing?.muted ?? false,
    status: "pending",
  };
  if (rule.deviceUID === undefined) delete rule.deviceUID; // like the helper: absent, not undefined
  return { ...state, rules: sortRules([...state.rules.filter((r) => r !== existing), rule]) };
}

/** The state with the rule's volume and/or mute changed. Status untouched: neither ever interrupts a route. */
export function withChanges(state: State, bundleId: string, changes: { volume?: number; muted?: boolean }): State {
  const existing = findRule(state, bundleId);
  if (!existing) return state;
  return { ...state, rules: state.rules.map((r) => (r === existing ? { ...r, ...changes } : r)) };
}

/** The state without a rule for `bundleId` (the app follows the system default again). */
export function withoutRule(state: State, bundleId: string): State {
  const existing = findRule(state, bundleId);
  return existing ? { ...state, rules: state.rules.filter((r) => r !== existing) } : state;
}

/** Bundle IDs are case-insensitive, like on the helper side. */
export function findRule(state: State, bundleId: string): Rule | undefined {
  const key = bundleId.toLowerCase();
  return state.rules.find((rule) => rule.bundleId.toLowerCase() === key);
}

/** The helper's order: by app name (else bundle ID), case-insensitive. Plain `<`, like Swift's String comparison. */
export function sortRules(rules: Rule[]): Rule[] {
  const key = (rule: Rule) => (rule.appName ?? rule.bundleId).toLowerCase();
  return [...rules].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

// MARK: - Volume

/** The Volume ▸ submenu, loudest first. */
export const VOLUME_PRESETS = [1, 0.75, 0.5, 0.25, 0.1, 0];

/**
 * One Louder/Quieter step: to the next multiple of 10% in that direction, so 25% goes up to 30% (not 35%) and down
 * to 20%. Whole percents internally, so 0.1 + 0.2 floating-point noise can't creep in.
 */
export function stepVolume(volume: number, direction: "up" | "down"): number {
  const percent = Math.round(volume * 100);
  const next = direction === "up" ? Math.floor(percent / 10) * 10 + 10 : Math.ceil(percent / 10) * 10 - 10;
  return Math.min(100, Math.max(0, next)) / 100;
}

/** The state with the system volume and/or mute changed (no-op without a default output). */
export function withSystemVolume(state: State, changes: { volume?: number; muted?: boolean }): State {
  return state.systemVolume ? { ...state, systemVolume: { ...state.systemVolume, ...changes } } : state;
}

/** A text "slider" for a list row, which can't show a real one: 0.6 → "▰▰▰▰▰▰▱▱▱▱". Rounds to the nearest segment. */
export function volumeBar(volume: number, segments = 10): string {
  const filled = Math.min(segments, Math.max(0, Math.round(volume * segments)));
  return "▰".repeat(filled) + "▱".repeat(segments - filled);
}

/**
 * What a volume pick means for something at `current`: nothing to do ("already at 40%"), or the changes to send.
 * Picking a volume while muted also unmutes, like the macOS volume keys; the API itself keeps the two independent.
 */
export function volumeChange(
  name: string,
  current: { volume: number; muted: boolean },
  volume: number,
): { already: string } | { changes: { volume: number; muted?: boolean }; message: string } {
  if (!current.muted && Math.abs(current.volume - volume) < 0.005) {
    return { already: `${name} is already at ${formatVolume(volume)}` };
  }
  return current.muted
    ? { changes: { volume, muted: false }, message: `${name}: ${formatVolume(volume)}, unmuted` }
    : { changes: { volume }, message: `${name}: ${formatVolume(volume)}` };
}

/** "40%". */
export function formatVolume(volume: number): string {
  return `${Math.round(volume * 100)}%`;
}
