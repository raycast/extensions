import type { CheatsheetDraft, CheatsheetInput, DraftValidation, FieldErrors } from "./types";

export const TITLE_MAX_CHARACTERS = 120;
export const DESCRIPTION_MAX_CHARACTERS = 300;
export const CATEGORY_MAX_CHARACTERS = 60;

export function countCharacters(value: string): number {
  return Array.from(value).length;
}

export function comparableText(value: string): string {
  return value.normalize("NFC").toLowerCase();
}

export function validateInput(input: CheatsheetInput): DraftValidation {
  const title = input.title.trim();
  const description = input.description.trim();
  const category = input.category.trim();
  const markdown = input.markdown;
  const errors: FieldErrors = {};

  if (!title) {
    errors.title = "Enter a title.";
  } else if (countCharacters(title) > TITLE_MAX_CHARACTERS) {
    errors.title = `Title must be ${TITLE_MAX_CHARACTERS} characters or fewer.`;
  }

  if (countCharacters(description) > DESCRIPTION_MAX_CHARACTERS) {
    errors.description = `Description must be ${DESCRIPTION_MAX_CHARACTERS} characters or fewer.`;
  }

  if (countCharacters(category) > CATEGORY_MAX_CHARACTERS) {
    errors.category = `Category must be ${CATEGORY_MAX_CHARACTERS} characters or fewer.`;
  }

  if (!/\S/u.test(markdown)) {
    errors.markdown = "Enter some Markdown.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, draft: { title, description, category, markdown } };
}

export function validateDraft(draft: CheatsheetDraft): DraftValidation {
  const errors: FieldErrors = {};

  if (!draft.title || draft.title !== draft.title.trim()) {
    errors.title = "Enter a title.";
  } else if (countCharacters(draft.title) > TITLE_MAX_CHARACTERS) {
    errors.title = `Title must be ${TITLE_MAX_CHARACTERS} characters or fewer.`;
  }

  if (draft.description !== draft.description.trim()) {
    errors.description = "Description must not have leading or trailing whitespace.";
  } else if (countCharacters(draft.description) > DESCRIPTION_MAX_CHARACTERS) {
    errors.description = `Description must be ${DESCRIPTION_MAX_CHARACTERS} characters or fewer.`;
  }

  if (draft.category !== draft.category.trim()) {
    errors.category = "Category must not have leading or trailing whitespace.";
  } else if (countCharacters(draft.category) > CATEGORY_MAX_CHARACTERS) {
    errors.category = `Category must be ${CATEGORY_MAX_CHARACTERS} characters or fewer.`;
  }

  if (!/\S/u.test(draft.markdown)) {
    errors.markdown = "Enter some Markdown.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    draft: { title: draft.title, description: draft.description, category: draft.category, markdown: draft.markdown },
  };
}
