import { getPreferenceValues } from "@raycast/api";
import { api } from "../api";
import { Persona } from "../types";
import { getAppPersona, getLastPersona } from "../preferences";
import { choosePersona, findPersona } from "./rewrite";

/** User personas first, then built-ins (built-ins are optional; ignore failures). */
export async function loadAllPersonas(): Promise<Persona[]> {
  const [mine, builtIn] = await Promise.all([api.getPersonas(), api.getBuiltInPersonas().catch(() => [] as Persona[])]);
  return [...mine, ...builtIn.map((p) => ({ ...p, isBuiltIn: true }))];
}

/**
 * Persona for quick commands (selection rewrite/humanize). Order:
 * persona remembered for the frontmost app in "Write with ToneClone",
 * then the Default Persona preference, then the last persona used to write, then the first persona.
 */
export async function resolveQuickPersona(personas: Persona[], appName?: string): Promise<Persona | undefined> {
  const { defaultPersona } = getPreferenceValues<Preferences>();
  const appPersona = appName ? await getAppPersona("generate", appName) : undefined;
  const lastPersona = await getLastPersona("generate");
  return choosePersona(personas, [appPersona, defaultPersona, lastPersona]);
}

/** The persona named in the Default Persona preference, if set and it still exists. */
export async function resolveConfiguredPersona(): Promise<Persona | undefined> {
  const { defaultPersona } = getPreferenceValues<Preferences>();
  // Global StyleGuard still requires authentication, but must not call plan-gated persona endpoints.
  if (!defaultPersona?.trim()) return undefined;
  try {
    return findPersona(await loadAllPersonas(), defaultPersona);
  } catch (error) {
    // Only the server's explicit expired-plan response permits global fallback.
    // Authentication, permission, and network failures must still reach the caller.
    if (error instanceof Error && error.message === "trial_expired") return undefined;
    throw error;
  }
}

/**
 * Persona for AI tools. An explicitly requested persona must exist; otherwise the error
 * lists the available names so Raycast AI can retry or ask the user.
 */
export async function resolveToolPersona(requested: string | undefined): Promise<Persona> {
  const personas = await loadAllPersonas();
  if (personas.length === 0) {
    throw new Error("No ToneClone personas found. Create one at https://app.toneclone.ai/personas");
  }
  if (requested?.trim()) {
    const match = findPersona(personas, requested);
    if (!match) {
      const names = personas.map((p) => p.name).join(", ");
      throw new Error(`Persona "${requested}" not found. Available personas: ${names}`);
    }
    return match;
  }
  const { defaultPersona } = getPreferenceValues<Preferences>();
  const lastPersona = await getLastPersona("generate");
  // choosePersona only returns undefined for an empty list, which is handled above.
  return choosePersona(personas, [defaultPersona, lastPersona]) as Persona;
}
