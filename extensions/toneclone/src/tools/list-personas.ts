import { loadAllPersonas } from "../utils/persona-resolver";
import { isPersonaTrained } from "../utils/training-status";

/**
 * List the user's ToneClone personas (writing voices). Call this when the user asks which personas
 * they have, or when a requested persona name doesn't match. Personas marked builtIn are generic
 * styles; the others are trained on the user's own writing. `trained` means ready to use:
 * built-in voices are ready without user training samples.
 */
export default async function tool() {
  const personas = await loadAllPersonas();
  return personas.map((p) => ({
    name: p.name,
    id: p.personaId,
    builtIn: Boolean(p.isBuiltIn),
    trained: p.isBuiltIn ? true : isPersonaTrained(p),
  }));
}
