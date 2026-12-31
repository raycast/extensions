import type { Cheatsheet, CheatsheetDraft, UpdateCheck } from "./types";
import { RECORD_SCHEMA_VERSION } from "./types";

export function createCheatsheetRecord(id: string, draft: CheatsheetDraft, now = new Date()): Cheatsheet {
  const timestamp = now.toISOString();
  return {
    id,
    schemaVersion: RECORD_SCHEMA_VERSION,
    title: draft.title,
    description: draft.description,
    category: draft.category,
    markdown: draft.markdown,
    createdAt: timestamp,
    updatedAt: timestamp,
    revision: 1,
  };
}

export function applyCheatsheetUpdate(existing: Cheatsheet, draft: CheatsheetDraft, now = new Date()): UpdateCheck {
  if (isSameContent(existing, draft)) {
    return { status: "unchanged", record: existing };
  }

  return {
    status: "updated",
    record: {
      ...existing,
      title: draft.title,
      description: draft.description,
      category: draft.category,
      markdown: draft.markdown,
      updatedAt: now.toISOString(),
      revision: existing.revision + 1,
    },
  };
}

function isSameContent(existing: Cheatsheet, draft: CheatsheetDraft): boolean {
  return (
    existing.title === draft.title &&
    existing.description === draft.description &&
    existing.category === draft.category &&
    existing.markdown === draft.markdown
  );
}
