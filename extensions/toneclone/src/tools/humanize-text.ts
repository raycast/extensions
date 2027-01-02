import { api } from "../api";
import { findPersona } from "../utils/rewrite";
import { loadAllPersonas, resolveConfiguredPersona } from "../utils/persona-resolver";

type Input = {
  /**
   * The exact text to clean up, verbatim.
   */
  text: string;
  /**
   * Optional persona name or ID whose StyleGuard word list to apply. If omitted, uses the
   * Default Persona preference. Without either, applies global StyleGuard rules.
   */
  persona?: string;
};

/**
 * Remove AI-sounding words and phrases ("delve", "seamless", etc.) from text with ToneClone
 * StyleGuard, without rewriting it. Use when the user asks to humanize text or make it sound
 * less like AI. Returns the cleaned text; show it verbatim.
 */
export default async function tool(input: Input) {
  let personaId: string | undefined;
  let personaName: string | undefined;
  if (input.persona?.trim()) {
    const persona = findPersona(await loadAllPersonas(), input.persona);
    if (!persona) {
      throw new Error(`Persona "${input.persona}" not found. Call list-personas to see available personas.`);
    }
    personaId = persona.personaId;
    personaName = persona.name;
  } else {
    const persona = await resolveConfiguredPersona();
    personaId = persona?.personaId;
    personaName = persona?.name;
  }
  const response = await api.humanizeText({ text: input.text, personaId });
  return { persona: personaName, styleGuardScope: personaId ? "persona" : "global", text: response.content };
}
