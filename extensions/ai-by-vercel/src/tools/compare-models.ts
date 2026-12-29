import type { Tool } from "@raycast/api";
import { askModels, questionConfirmation } from "../services/model-questions";

type Input = {
  /** Two or more distinct model IDs returned by list-models. Preserve route prefixes. */
  models: string[];
  /** The same question to send to every selected model. */
  question: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({ models, question }) =>
  questionConfirmation(question, models);

/** Ask the requested models in parallel. Compare their actual answers and report any failed model separately. */
export default async function compareModels({ models, question }: Input) {
  const ids = [...new Set(models)];
  if (ids.length < 2) throw new Error("Select at least two different model IDs from list-models.");
  return askModels(question, ids);
}
