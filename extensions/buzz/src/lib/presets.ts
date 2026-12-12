import { LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { isStatusDuration, type StatusDuration } from "./status-duration";

export interface StatusPreset {
  id: string;
  emoji: string;
  text: string;
  /** How long a status set from it lasts. Absent when it does not clear. */
  duration?: StatusDuration;
}

type PresetInput = Omit<StatusPreset, "id">;

/**
 * The fields of a preset as they are stored. "never" is stored as no duration,
 * which is also what presets saved before durations existed have. So is a
 * duration this version does not know, so that the preset itself is kept.
 */
function presetFields({ emoji, text, duration }: PresetInput): PresetInput {
  const lasting = !isStatusDuration(duration) || duration === "never";
  return { emoji, text, ...(lasting ? {} : { duration }) };
}

function trimmed(input: PresetInput): PresetInput {
  return presetFields({ ...input, emoji: input.emoji.trim(), text: input.text.trim() });
}

export const PRESETS_KEY = "buzz.status.presets";
export const SEEDED_KEY = "buzz.status.presetsSeeded";

/**
 * Seeded once on first run. The seeded flag is stored separately from the list
 * so that deleting a starter preset makes it stay deleted, rather than being
 * restored the next time the list is empty.
 */
export const STARTER_PRESETS: Omit<StatusPreset, "id">[] = [
  { emoji: "\u{1F4C5}", text: "In a meeting" },
  { emoji: "\u{1F9E0}", text: "Focus time" },
  { emoji: "\u{1F374}", text: "Lunch" },
  { emoji: "\u{1F3D6}", text: "Out of office" },
  { emoji: "\u{1F3E1}", text: "Working remotely" },
  { emoji: "\u{1F334}", text: "On holiday" },
];

function isPreset(value: unknown): value is StatusPreset {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === "string" && typeof v.emoji === "string" && typeof v.text === "string";
}

async function read(): Promise<StatusPreset[]> {
  const raw = await LocalStorage.getItem<string>(PRESETS_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    // A corrupt or hand-edited value must never brick the command, so anything
    // unexpected degrades to an empty list instead of throwing.
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isPreset).map((preset) => ({ id: preset.id, ...presetFields(preset) }));
  } catch {
    return [];
  }
}

async function write(presets: StatusPreset[]): Promise<void> {
  await LocalStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
}

export async function listPresets(): Promise<StatusPreset[]> {
  const seeded = await LocalStorage.getItem<string>(SEEDED_KEY);
  if (!seeded) {
    const starters = STARTER_PRESETS.map((p) => ({ ...p, id: randomUUID() }));
    await write(starters);
    await LocalStorage.setItem(SEEDED_KEY, "true");
    return starters;
  }
  return read();
}

export async function createPreset(input: PresetInput): Promise<StatusPreset> {
  const preset: StatusPreset = { id: randomUUID(), ...trimmed(input) };
  const presets = await read();
  await write([...presets, preset]);
  return preset;
}

export async function updatePreset(id: string, input: PresetInput): Promise<void> {
  const presets = await read();
  await write(presets.map((p) => (p.id === id ? { id, ...trimmed(input) } : p)));
}

export async function deletePreset(id: string): Promise<void> {
  const presets = await read();
  await write(presets.filter((p) => p.id !== id));
}
