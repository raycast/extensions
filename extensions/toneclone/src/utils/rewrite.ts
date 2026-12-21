// Pure helpers shared by the selection commands and AI tools. No @raycast/api imports so they stay unit-testable.

export const DEFAULT_REWRITE_INSTRUCTIONS =
  "Rewrite the following text so it sounds like this persona, preserving its meaning and concrete facts. " +
  "Keep names, dates, numbers, links, and commitments unchanged unless the user explicitly requests a change. " +
  "Do not replace supplied facts with placeholders. Return only the rewritten text.";

export interface PersonaLike {
  personaId: string;
  name: string;
  isBuiltIn?: boolean;
}

/** Find a persona by exact ID, then by case-insensitive name, then by unique name prefix. */
export function findPersona<T extends PersonaLike>(personas: T[], query: string | undefined): T | undefined {
  const q = query?.trim();
  if (!q) return undefined;
  const byId = personas.find((p) => p.personaId === q);
  if (byId) return byId;
  const lower = q.toLowerCase();
  const byName = personas.find((p) => p.name.trim().toLowerCase() === lower);
  if (byName) return byName;
  const prefixed = personas.filter((p) => p.name.trim().toLowerCase().startsWith(lower));
  return prefixed.length === 1 ? prefixed[0] : undefined;
}

/**
 * Pick the persona for a quick command or tool. Candidates are tried in order
 * (explicit request, default-persona preference, per-app memory, last used);
 * the first one that still exists wins. Falls back to the first user persona.
 */
export function choosePersona<T extends PersonaLike>(
  personas: T[],
  candidates: Array<string | undefined>,
): T | undefined {
  for (const candidate of candidates) {
    const match = findPersona(personas, candidate);
    if (match) return match;
  }
  return personas.find((p) => !p.isBuiltIn) ?? personas[0];
}

/** Raycast's getSelectedText throws when nothing is selected; also treat whitespace-only as empty. */
export function hasUsableSelection(text: string | undefined): text is string {
  return typeof text === "string" && text.trim().length > 0;
}
