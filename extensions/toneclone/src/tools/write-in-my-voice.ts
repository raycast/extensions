import { api } from "../api";
import { resolveToolPersona } from "../utils/persona-resolver";

type Input = {
  /**
   * What to write, in the user's words, e.g. "a reply declining the meeting, suggest next Tuesday".
   * Include the recipient, purpose, and any facts that must appear. Do not draft the text yourself.
   */
  prompt: string;
  /**
   * Optional persona name or ID (from list-personas). Omit to use the user's default persona.
   */
  persona?: string;
  /**
   * Optional source material to respond to or draw from, such as the email being replied to,
   * the selected text, or notes. Pass it verbatim.
   */
  context?: string;
};

/**
 * Write new text in the user's own voice with ToneClone (emails, replies, posts, messages).
 * Returns the finished text; show it to the user verbatim.
 */
export default async function tool(input: Input) {
  const persona = await resolveToolPersona(input.persona);
  const response = await api.generateText({
    personaId: persona.personaId,
    prompt: input.prompt,
    context: input.context ?? "",
  });
  return { persona: persona.name, text: response.content };
}
