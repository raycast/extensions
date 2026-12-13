import { createHash, randomUUID } from "node:crypto";

export const newNoteId = (): string => randomUUID();

/** Short, stable fingerprint of some text. Not for security. */
export const hashText = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 32);

/**
 * Id for a note saved before notes had ids. It depends only on what is stored, so every
 * command that loads the same file agrees on it until the id is written back.
 *
 * @param occurrence how many earlier notes in the file share this creation date and title
 */
export const legacyNoteId = (storedCreatedAt: string, title: string, occurrence: number): string => {
  const base = `legacy-${hashText(`${storedCreatedAt}\n${title}`).slice(0, 20)}`;
  return occurrence === 0 ? base : `${base}-${occurrence + 1}`;
};
