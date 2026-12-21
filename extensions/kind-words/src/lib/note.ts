import { occasionById, templatesFor } from "../data/templates.schema";
import { isOccasionId, type OccasionId } from "../types";
import { renderTemplate } from "./template";
import { addressTo } from "./text";

/** Form values Raycast restores from an unfinished Write a Kind Note draft, keyed by field id. */
export interface KindNoteDraft {
  occasion?: string;
  name?: string;
  note?: string;
  [field: string]: string | undefined;
}

/**
 * Answers are kept per occasion ("thanks_did", "repair_did"), because the same slot key can mean different
 * things: in a thank-you `did` is what they did, in an apology it's what you did.
 */
export function fieldId(occasion: OccasionId, key: string): string {
  return `${occasion}_${key}`;
}

export function answersFrom(draft: KindNoteDraft | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, value] of Object.entries(draft ?? {})) {
    const [occasion] = id.split("_");
    if (isOccasionId(occasion) && typeof value === "string") out[id] = value;
  }
  return out;
}

export function valuesFor(occasion: OccasionId, answers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(occasionById(occasion).slots.map((s) => [s.key, answers[fieldId(occasion, s.key)] ?? ""]));
}

/** Finds the template a restored draft was generated from, so the note keeps following the fields. */
export function templateForDraft(
  draft: KindNoteDraft | undefined,
  occasion: OccasionId,
  answers: Record<string, string>,
) {
  if (!draft?.note) return undefined;
  const values = valuesFor(occasion, answers);
  return templatesFor(occasion).find((t) => addressTo(draft.name, renderTemplate(t.text, values)) === draft.note);
}
