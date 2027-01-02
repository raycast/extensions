import { getCacheScope } from "./api";

/**
 * Raycast keeps one unfinished New Post form for the extension, whatever the
 * API key. The form's "When" carries which key it was written with, because a
 * draft holds nothing but the form's own fields.
 */
export type When = "schedule" | "now" | "draft";

const WHENS: When[] = ["schedule", "now", "draft"];

/** The value of a "When" option for the API key in use. */
export function toWhenValue(when: When): string {
  return `${when}:${getCacheScope()}`;
}

export function fromWhenValue(value: string | null | undefined): When {
  const when = value?.split(":")[0];
  return WHENS.find((candidate) => candidate === when) ?? "schedule";
}

/** Whether an unfinished form was written with the API key in use. */
export function isFromThisKey(draftValues: { when?: string | null }): boolean {
  return draftValues.when === toWhenValue(fromWhenValue(draftValues.when));
}
