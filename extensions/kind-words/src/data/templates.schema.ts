import { checkTemplate } from "../lib/template";
import { isOccasionId, type Occasion, type OccasionId, type Slot, type Template } from "../types";
import raw from "./templates.json";

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateSlot(entry: unknown, where: string): Slot {
  if (typeof entry !== "object" || entry === null) throw new Error(`${where}: slot is not an object`);
  const s = entry as Record<string, unknown>;
  if (typeof s.key !== "string" || !/^[a-z][a-zA-Z0-9]*$/.test(s.key)) {
    throw new Error(`${where}: invalid slot key ${JSON.stringify(s.key)}`);
  }
  if (!isNonEmptyString(s.label)) throw new Error(`${where}: slot ${s.key} has no label`);
  if (!isNonEmptyString(s.placeholder)) throw new Error(`${where}: slot ${s.key} has no placeholder`);
  if (s.optional !== undefined && typeof s.optional !== "boolean") {
    throw new Error(`${where}: slot ${s.key} optional must be boolean`);
  }
  if (s.repeats !== undefined && !(Array.isArray(s.repeats) && s.repeats.every(isNonEmptyString))) {
    throw new Error(`${where}: slot ${s.key} repeats must be a list of words`);
  }
  return {
    key: s.key,
    label: s.label,
    placeholder: s.placeholder,
    repeats: s.repeats,
    optional: s.optional === true,
  };
}

export function validate(data: unknown): { occasions: Occasion[]; templates: Template[] } {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new Error("templates.json: expected an object with occasions and templates");
  }
  const d = data as Record<string, unknown>;
  if (!Array.isArray(d.occasions) || !Array.isArray(d.templates)) {
    throw new Error("templates.json: expected occasions and templates arrays");
  }

  const occasions: Occasion[] = [];
  const byId = new Map<OccasionId, Occasion>();
  for (const entry of d.occasions) {
    if (typeof entry !== "object" || entry === null) throw new Error("templates.json: occasion is not an object");
    const o = entry as Record<string, unknown>;
    if (!isOccasionId(o.id)) throw new Error(`templates.json: invalid occasion id ${JSON.stringify(o.id)}`);
    if (byId.has(o.id)) throw new Error(`templates.json: duplicate occasion ${o.id}`);
    if (!isNonEmptyString(o.title)) throw new Error(`templates.json: occasion ${o.id} has no title`);
    if (!isNonEmptyString(o.hint)) throw new Error(`templates.json: occasion ${o.id} has no hint`);
    if (!Array.isArray(o.slots) || o.slots.length === 0 || o.slots.length > 3) {
      throw new Error(`templates.json: occasion ${o.id} needs 1–3 slots`);
    }
    const slots = o.slots.map((s) => validateSlot(s, `occasion ${o.id}`));
    if (new Set(slots.map((s) => s.key)).size !== slots.length) {
      throw new Error(`templates.json: occasion ${o.id} has duplicate slot keys`);
    }
    if (!slots.some((s) => !s.optional)) throw new Error(`templates.json: occasion ${o.id} has no required slot`);
    const occasion: Occasion = { id: o.id, title: o.title, hint: o.hint, slots };
    occasions.push(occasion);
    byId.set(o.id, occasion);
  }

  const seen = new Set<string>();
  const templates: Template[] = [];
  for (const entry of d.templates) {
    if (typeof entry !== "object" || entry === null) throw new Error("templates.json: template is not an object");
    const t = entry as Record<string, unknown>;
    if (!isNonEmptyString(t.id)) throw new Error(`templates.json: invalid template id ${JSON.stringify(t.id)}`);
    if (seen.has(t.id)) throw new Error(`templates.json: duplicate template id ${t.id}`);
    if (!isOccasionId(t.occasion) || !byId.has(t.occasion)) {
      throw new Error(`templates.json: template ${t.id} has unknown occasion ${String(t.occasion)}`);
    }
    if (!isNonEmptyString(t.text)) throw new Error(`templates.json: template ${t.id} has no text`);
    const template: Template = { id: t.id, occasion: t.occasion, text: t.text };
    checkTemplate(template, byId.get(t.occasion)!);
    seen.add(t.id);
    templates.push(template);
  }

  for (const occasion of occasions) {
    if (!templates.some((t) => t.occasion === occasion.id)) {
      throw new Error(`templates.json: occasion ${occasion.id} has no templates`);
    }
  }

  return { occasions, templates };
}

const parsed = validate(raw);
export const occasions: readonly Occasion[] = parsed.occasions;
export const templates: readonly Template[] = parsed.templates;

export function occasionById(id: OccasionId): Occasion {
  const found = occasions.find((o) => o.id === id);
  if (!found) throw new Error(`Unknown occasion ${id}`);
  return found;
}

export function templatesFor(id: OccasionId): Template[] {
  return templates.filter((t) => t.occasion === id);
}
