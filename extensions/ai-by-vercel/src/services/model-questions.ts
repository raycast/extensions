import { isTokenPassModel } from "../catalog";
import { askMultipleModels } from "./ai";
import { availableModels } from "./models";

export function questionConfirmation(question: string, ids: string[]) {
  return {
    message: ids.every(isTokenPassModel)
      ? "Send this question using Token Pass only?"
      : "Send this question? Standard routes may use AI Gateway credits.",
    info: [
      { name: ids.length === 1 ? "Model" : "Models", value: ids.join(", ") },
      { name: "Question", value: question },
    ],
  };
}

export async function askModels(question: string, ids: string[]) {
  const prompt = question.trim();
  if (!prompt) throw new Error("Enter a question.");
  const { models } = await availableModels();
  const unavailable = ids.filter((id) => !models.some((model) => model.id === id));
  if (unavailable.length) {
    throw new Error("Use list-models to select available routes. Unavailable: " + unavailable.join(", "));
  }
  const results = await askMultipleModels([{ role: "user", content: prompt }], ids);
  return results.map(({ model, response, status }) =>
    status === "completed" && response.trim()
      ? { model, response }
      : { model, error: "No answer received. Check the model and available usage." },
  );
}
