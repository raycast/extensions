import type { Tool } from "@raycast/api";
import { askModels, questionConfirmation } from "../services/model-questions";

type Input = {
  /** Exact model ID from list-models, including the route prefix. */
  model: string;
  /** The user's question to send to this model. */
  question: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({ model, question }) =>
  questionConfirmation(question, [model]);

/** Send the user's question to one explicitly requested Vercel model. */
export default async function askModel({ model, question }: Input) {
  const [result] = await askModels(question, [model]);
  return result;
}
