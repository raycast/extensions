import { Tool } from "@raycast/api";
import {
  getObjectiveTitle,
  setObjectiveCompleted,
} from "../lib/sunsama-client";

type Input = {
  /** The objective id, from get-objectives. */
  objectiveId: string;
  /** The objective's title, shown to the user if it can't be looked up. */
  title: string;
  /** false to mark it as incomplete again. Defaults to true. */
  completed?: boolean;
};

/** Mark a weekly objective as completed, or as incomplete again. */
export default async function tool(input: Input) {
  const completed = input.completed ?? true;
  await setObjectiveCompleted(input.objectiveId, completed);
  return { completed };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message:
    input.completed === false
      ? "Mark this objective as incomplete?"
      : "Mark this objective as completed?",
  // Looked up by id, so the user approves the one that will really change.
  info: [
    {
      name: "Objective",
      value: (await getObjectiveTitle(input.objectiveId)) ?? input.title,
    },
  ],
});
