import { api } from "../api";
import { resolveToolPersona } from "../utils/persona-resolver";

type Input = {
  /**
   * The exact text to rewrite, verbatim (for example the user's selected text or draft).
   */
  text: string;
  /**
   * Optional instruction such as "shorter", "more formal", or "for LinkedIn". Omit to simply
   * make the text sound like the user while keeping its meaning.
   */
  instructions?: string;
  /**
   * Optional persona name or ID (from list-personas). Omit to use the user's default persona.
   */
  persona?: string;
};

/**
 * Rewrite existing text so it sounds like the user, using their ToneClone persona.
 * Returns the rewritten text; show it to the user verbatim.
 */
export default async function tool(input: Input) {
  const persona = await resolveToolPersona(input.persona);
  const response = await api.rewriteText({
    personaId: persona.personaId,
    text: input.text,
    instructions: input.instructions,
  });
  return { persona: persona.name, text: response.content };
}
