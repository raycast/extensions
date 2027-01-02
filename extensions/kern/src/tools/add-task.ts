import { Tool } from "@raycast/api";

import { PartialAdd, type Added, addTask } from "../filing";

type Input = {
  /**
   * What the user wants to do, in their own words, with any day, deadline or detail they gave
   * ("call the dentist on Friday about the crown"). Several things in one sentence become several tasks.
   */
  text: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Add this to Kern? Kern AI writes it up as one or more tasks.",
  info: [{ name: "Words", value: input.text }],
});

/** Where each new task went: the Space Kern moved it to, or none (it waits in Recent until the user moves it). */
const placed = (added: Added[]) => added.map(({ space, ...a }) => ({ ...a, space: space ?? null }));

/** Adds tasks to Kern; Kern's own AI writes the words up (title, notes, dates, labels, priority) and moves each task to
 *  the Space it fits, unless the user turned Move automatically off. */
export default async function tool(input: Input) {
  try {
    const { added, notFiled, missed } = await addTask(input.text);
    return {
      added: placed(added),
      ...(notFiled ? { saved_as_typed: notFiled } : {}),
      ...(missed.length ? { not_added: missed } : {}),
    };
  } catch (e) {
    // some tasks were made before Kern stopped: say which, so they're not added twice
    if (e instanceof PartialAdd)
      return {
        added: placed(e.added),
        ...(e.missed.length ? { not_added: e.missed } : {}),
        error: `Kern stopped after these: ${e.message}`,
      };
    throw e;
  }
}
