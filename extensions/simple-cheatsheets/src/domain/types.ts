export const RECORD_SCHEMA_VERSION = 2 as const;

export interface Cheatsheet {
  id: string;
  schemaVersion: typeof RECORD_SCHEMA_VERSION;
  title: string;
  description: string;
  category: string;
  markdown: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
}

export interface CheatsheetInput {
  title: string;
  description: string;
  category: string;
  markdown: string;
}

export interface CheatsheetDraft {
  title: string;
  description: string;
  category: string;
  markdown: string;
}

export interface FieldErrors {
  title?: string;
  description?: string;
  category?: string;
  markdown?: string;
}

export type DraftValidation = { ok: true; draft: CheatsheetDraft } | { ok: false; errors: FieldErrors };

export type UpdateCheck = { status: "updated"; record: Cheatsheet } | { status: "unchanged"; record: Cheatsheet };
