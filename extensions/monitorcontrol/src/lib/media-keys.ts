export type MediaKeyKind = "brightness" | "volume";

export type MediaKeyName = "brightnessUp" | "brightnessDown" | "volumeUp" | "volumeDown" | "mute";

export interface MediaKeySpec {
  /** NX_KEYTYPE_* value handled by MonitorControl's media key listener. */
  keyType: number;
  kind: MediaKeyKind;
  /** -1 decreases, 1 increases, 0 toggles (mute). */
  direction: -1 | 0 | 1;
}

export const MEDIA_KEYS: Record<MediaKeyName, MediaKeySpec> = {
  brightnessUp: { keyType: 2, kind: "brightness", direction: 1 },
  brightnessDown: { keyType: 3, kind: "brightness", direction: -1 },
  volumeUp: { keyType: 0, kind: "volume", direction: 1 },
  volumeDown: { keyType: 1, kind: "volume", direction: -1 },
  mute: { keyType: 7, kind: "volume", direction: 0 },
};

export const DEFAULT_STEP_PERCENT = 6.25;
export const DEFAULT_VOLUME_STEP_PERCENT = 5;

export function controlStep(kind: MediaKeyKind, preferences: { stepSize?: string; volumeStepSize?: string }) {
  // Keep the original preference key for brightness to preserve existing settings.
  const percent =
    kind === "brightness"
      ? parseStepPercent(preferences.stepSize)
      : parseStepPercent(preferences.volumeStepSize, DEFAULT_VOLUME_STEP_PERCENT);
  return planStep(percent);
}

export function planStep(percent: number) {
  const desired = percent / 100;
  const candidate = (unit: number, fine: boolean) => {
    const presses = Math.max(1, Math.round(desired / unit));
    return { presses, fine, amount: presses * unit };
  };
  const standard = candidate(1 / 16, false);
  // MonitorControl's DDC displays use 1% fine steps for both controls.
  const precise = candidate(0.01, true);
  return Math.abs(precise.amount - desired) + Number.EPSILON < Math.abs(standard.amount - desired) ? precise : standard;
}

export class StepPreferenceError extends Error {
  constructor(defaultPercent = DEFAULT_STEP_PERCENT) {
    super(`Enter a percentage greater than 0 and up to 100, or leave the field empty to use ${defaultPercent}%.`);
    this.name = "StepPreferenceError";
  }
}

export function parseStepPercent(input: string | undefined, defaultPercent = DEFAULT_STEP_PERCENT): number {
  const text = (input ?? "").trim();
  if (!text) {
    return defaultPercent;
  }
  const normalized = text.replace(/%$/, "").replace(",", ".").trim();
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(normalized)) throw new StepPreferenceError(defaultPercent);
  const percent = Number(normalized);
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
    throw new StepPreferenceError(defaultPercent);
  }
  return percent;
}

export type BridgeFailureCode =
  | "busy"
  | "not-installed"
  | "not-running"
  | "media-keys-disabled"
  | "no-accessibility"
  | "unsafe-target"
  | "audio-output"
  | "no-response";

export type FailureCode = BridgeFailureCode;

export type PressResult =
  | { status: "sent"; changed: boolean; presses: number; beforeValue: number | null; value: number | null }
  | { status: BridgeFailureCode };

export interface ControlStateData {
  value: number | null;
  step: number;
  fine: boolean;
  displayName: string | null;
  displayId: number;
  mediaKeysEnabled: boolean;
  accessibility: boolean;
}

export type StateResult =
  | ({ status: "ok" } & ControlStateData)
  | { status: "not-installed" | "not-running" | "unsafe-target" | "audio-output" | "busy" };

const PRESS_FAILURES: readonly BridgeFailureCode[] = [
  "busy",
  "not-installed",
  "not-running",
  "media-keys-disabled",
  "no-accessibility",
  "unsafe-target",
  "audio-output",
  "no-response",
];

function parseJsonLine(output: string): Record<string, unknown> {
  const line = output.trim().split(/\r?\n/).filter(Boolean).pop();
  if (!line) {
    throw new Error("The MonitorControl helper returned no output.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    throw new Error("The MonitorControl helper returned an unexpected response.");
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("The MonitorControl helper returned an unexpected response.");
  }
  return parsed as Record<string, unknown>;
}

function toNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function parsePressResult(output: string): PressResult {
  const parsed = parseJsonLine(output);
  if (parsed.status === "sent") {
    return {
      status: "sent",
      changed: parsed.changed === true,
      presses: toNumberOrNull(parsed.presses) ?? 1,
      beforeValue: toNumberOrNull(parsed.beforeValue),
      value: toNumberOrNull(parsed.value),
    };
  }

  if (typeof parsed.status === "string" && PRESS_FAILURES.includes(parsed.status as BridgeFailureCode)) {
    return { status: parsed.status as BridgeFailureCode };
  }
  throw new Error("The MonitorControl helper returned an unknown status.");
}

export function parseStateResult(output: string): StateResult {
  const parsed = parseJsonLine(output);
  if (parsed.status === "ok") {
    const displayId = toNumberOrNull(parsed.displayId);
    if (!displayId || !Number.isInteger(displayId) || displayId < 0) throw new Error("Missing display identifier.");
    return {
      status: "ok",
      displayId,
      value: toNumberOrNull(parsed.value),
      step: toNumberOrNull(parsed.step) ?? 1 / 16,
      fine: parsed.fine === true,
      displayName: typeof parsed.displayName === "string" ? parsed.displayName : null,
      mediaKeysEnabled: parsed.mediaKeysEnabled === true,
      accessibility: parsed.accessibility === true,
    };
  }

  if (
    parsed.status === "busy" ||
    parsed.status === "not-installed" ||
    parsed.status === "not-running" ||
    parsed.status === "unsafe-target" ||
    parsed.status === "audio-output"
  ) {
    return { status: parsed.status };
  }
  throw new Error("The MonitorControl helper returned an unknown status.");
}

const LIMIT_EPSILON = 0.0001;

export function isAtLimit(name: MediaKeyName, value: number | null): boolean {
  if (value === null) {
    return false;
  }
  const { direction } = MEDIA_KEYS[name];
  if (direction > 0) {
    return value >= 1 - LIMIT_EPSILON;
  }
  if (direction < 0) {
    return value <= LIMIT_EPSILON;
  }
  return false;
}

export type FailureAction = "download" | "open" | "accessibility" | "sound";

export interface FailureDescription {
  title: string;
  message: string;
  action?: FailureAction;
}

export function describeFailure(code: FailureCode, kind: MediaKeyKind): FailureDescription {
  switch (code) {
    case "busy":
      return { title: "Adjustment in Progress", message: "Wait for the current adjustment to finish, then try again." };
    case "unsafe-target":
      return {
        title: "Could Not Verify Display",
        message:
          "Select the screen under the pointer in MonitorControl’s Keyboard settings, check the display controls, then reload with ⌘ R.",
        action: "open",
      };
    case "audio-output":
      return {
        title: "Check Sound Output",
        message:
          "Select the target display as the HDMI or DisplayPort output in System Settings → Sound, then reload with ⌘ R.",
        action: "sound",
      };
    case "not-installed":
      return {
        title: "MonitorControl Is Not Installed",
        message: "Install MonitorControl to control your display's brightness and volume from Raycast.",
        action: "download",
      };
    case "not-running":
      return {
        title: "MonitorControl Is Not Running",
        message: "Open MonitorControl and try again.",
        action: "open",
      };
    case "media-keys-disabled":
      return {
        title: "Enable Media Keys in MonitorControl",
        message: `In MonitorControl Settings → Keyboard, choose the standard ${kind} keys or both standard and custom shortcuts.`,
        action: "open",
      };
    case "no-accessibility":
      return {
        title: "Grant Raycast Accessibility Access",
        message: "Enable Raycast in System Settings → Privacy & Security → Accessibility so it can send media keys.",
        action: "accessibility",
      };
    case "no-response":
      return {
        title: "MonitorControl Did Not Respond",
        message:
          "Check that MonitorControl has Accessibility access, supports this control on the display, and is set to handle its media keys.",
        action: "open",
      };
  }
}
