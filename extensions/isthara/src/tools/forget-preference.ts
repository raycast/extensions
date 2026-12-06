import { removeMemory } from "../lib/memory";

type Input = {
  /**
   * The `id` of the preference, from `get-preferences`.
   */
  id: string;
};

/**
 * Deletes a saved food preference. Returns the preference that was forgotten.
 */
export default async function (input: Input) {
  const removed = await removeMemory(input.id);
  if (!removed) throw new Error("No saved preference has that id. Call get-preferences for the ids.");
  return { forgotten: removed.text };
}
