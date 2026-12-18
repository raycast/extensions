import type { ChannelMessage, Device, Step, TransportAction } from "./model";

/**
 * The device a step form should actually use. Devices load asynchronously, so a form can mount
 * before any exist and capture an empty selection.
 *
 * For a NEW step the selection falls back to the first available device, so the dropdown never sits
 * on a value it cannot show and a freshly added step always targets something real.
 *
 * For an EDITED step the fallback is deliberately withheld: if the step's device was deleted, the
 * original (now-missing) id is returned so the dropdown shows no valid device and the user must make
 * an explicit choice, rather than silently retargeting the step at whatever happens to be first.
 *
 * Returns "" only when there are no devices at all.
 */
export function resolveDeviceId(selectedId: string, devices: Pick<Device, "id">[], isNew: boolean): string {
  if (devices.some((device) => device.id === selectedId)) {
    return selectedId;
  }
  if (!isNew && selectedId !== "" && devices.length > 0) {
    // Keep an edited step's deleted device visible as a missing selection; do not fall back.
    return selectedId;
  }
  return devices[0]?.id ?? "";
}

/**
 * The step form's device validation error, or undefined when the selection is usable. An edited
 * step whose device was deleted keeps that id (see resolveDeviceId), so it fails here until the user
 * picks a device that exists.
 */
export function deviceChoiceError(
  selectedId: string,
  devices: Pick<Device, "id">[],
  isNew: boolean,
): string | undefined {
  const resolved = resolveDeviceId(selectedId, devices, isNew);
  if (resolved === "") {
    return "Choose a device";
  }
  if (!devices.some((device) => device.id === resolved)) {
    return "This step's device was deleted. Choose another";
  }
  return undefined;
}

/** A name field's validation error. Names are saved trimmed, so whitespace alone counts as empty. */
export function nameError(value: string | undefined, noun: "macro" | "device"): string | undefined {
  return (value ?? "").trim() === "" ? `Give the ${noun} a name` : undefined;
}

/**
 * The tag picker's choices: every tag used by any macro plus anything already selected (an edited
 * macro may carry a tag no longer used elsewhere), distinct and sorted. Empty means there is
 * nothing to pick yet.
 */
export function tagChoices(allTags: string[], selected: string[]): string[] {
  return [...new Set([...allTags, ...selected])].sort();
}

/**
 * A macro's tags on submit: the picked tags plus the free-text, comma-separated ones, which Raycast's
 * TagPicker can't take, trimmed and distinct. `selected` is undefined when the picker is hidden,
 * because Raycast submits only the fields it renders.
 */
export function mergeTags(selected: string[] | undefined, typed: string): string[] {
  const typedTags = typed
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
  return [...new Set([...(selected ?? []), ...typedTags])];
}

/** The name a new macro is stored under until it is given one. */
export const UNTITLED_MACRO = "Untitled Macro";

/**
 * The name field's starting value: the macro's name, or empty while it is still untitled, so naming
 * a new macro doesn't start with deleting a stand-in (a focused Raycast text field does not select
 * its contents).
 */
export function nameFieldValue(name: string): string {
  return name === UNTITLED_MACRO ? "" : name;
}

/**
 * The macro editor's navigation title. The editor saves every change as it is made, so this is
 * where the user sees that nothing is waiting to be saved. `saved` is false only for a new macro
 * nobody has changed yet, which isn't written until its first change.
 */
export function saveStatus(saved: boolean, stepCount: number): string {
  if (!saved) return "Saves as you edit";
  if (stepCount === 0) return "Saved · no steps";
  return `Saved · ${stepCount} ${stepCount === 1 ? "step" : "steps"}`;
}

/** What one row of the macro editor's step list shows. `kind` picks the icon. */
export interface StepItem {
  kind: Step["type"];
  title: string;
  /** The target device's name, shown as a pill. Absent for a wait, which targets no device. */
  device?: string;
}

/** Describes a step for the macro editor, naming its device (or flagging one that was deleted). */
export function stepItem(step: Step, devices: Pick<Device, "id" | "name">[]): StepItem {
  const item: StepItem = { kind: step.type, title: describeStep(step) };
  if (step.type !== "wait") {
    item.device = devices.find((device) => device.id === step.deviceId)?.name ?? "Missing device";
  }
  return item;
}

/** Returns a copy of `steps` with the step at `index` replaced, for editing a step in place. */
export function replaceStep(steps: Step[], index: number, step: Step): Step[] {
  return steps.map((current, i) => (i === index ? step : current));
}

/** A one-line, read-only summary of a step. */
export function describeStep(step: Step): string {
  switch (step.type) {
    case "message":
      return describeMessage(step.message);
    case "transport":
      return `Transport ${describeTransportAction(step.action)}`;
    case "raw":
      return `Raw ${step.hex}`;
    case "wait":
      return `Wait ${step.ms} ms`;
  }
}

function describeMessage(message: ChannelMessage): string {
  switch (message.type) {
    case "cc":
      return `CC ${message.controller} = ${message.value}`;
    case "note":
      return `Note ${message.note} vel ${message.velocity} for ${message.durationMs} ms`;
    case "program":
      return `Program ${message.program}${message.bank === undefined ? "" : ` bank ${message.bank}`}`;
  }
}

export function describeTransportAction(action: TransportAction): string {
  return action.charAt(0).toUpperCase() + action.slice(1);
}

/**
 * Reads a form's whole-number field. Only plain digits count, so a blank field is an error rather
 * than `Number("")`'s silent 0, and "0x10" or "1e2" are not read as numbers the user never typed.
 */
export function parseWholeNumber(raw: string, label: string, min: number): number {
  const trimmed = raw.trim();
  if (trimmed === "") {
    throw new Error("Enter a number");
  }
  const value = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || value < min) {
    throw new Error(`${label} must be a whole number ${min} or more, got "${raw}"`);
  }
  return value;
}

/** Reads a form field that must be one 7-bit MIDI data byte (0-127). */
export function parseDataByte(raw: string, label: string): number {
  const trimmed = raw.trim();
  if (trimmed === "") {
    throw new Error("Enter a number from 0 to 127");
  }
  if (!/^\d+$/.test(trimmed) || Number(trimmed) > 127) {
    throw new Error(`${label} must be 0-127, got "${raw}"`);
  }
  return Number(trimmed);
}
