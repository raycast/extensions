import { Action, Tool } from "@raycast/api";
import { getMemories, removeMemory } from "../lib/memory";

type Input = {
  /**
   * The `id` of the preference, from `get-preferences`.
   */
  id: string;
};

/** Forgetting can't be undone, so the user sees which preference goes. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const memory = (await getMemories()).find((m) => m.id === input.id);
  if (!memory) return undefined; // The tool reports the unknown id.
  return {
    style: Action.Style.Destructive,
    message: "Forget this preference?",
    info: [
      { name: "Preference", value: memory.text },
      ...(memory.dish ? [{ name: "Dish", value: [memory.dish, memory.options].filter(Boolean).join(", ") }] : []),
    ],
  };
};

/**
 * Deletes a saved food preference. Returns the preference that was forgotten.
 */
export default async function (input: Input) {
  const removed = await removeMemory(input.id);
  if (!removed) throw new Error("No saved preference has that id. Call get-preferences for the ids.");
  return { forgotten: removed.text };
}
