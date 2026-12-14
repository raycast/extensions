import { Tool } from "@raycast/api";
import { call, talks } from "../api";
import { pollInput, question } from "../model";
type Input = { talkId: number; prompt: string; /** Omit for open text. */ choices?: string[] };
export const confirmation: Tool.Confirmation<Input> = async ({ talkId, prompt, choices }) => {
  const t = (await talks(false)).find((t) => t.id === talkId);
  if (!t) throw new Error("Talk not found");
  return {
    message: `Add a question to ${t.title} (${t.state})?`,
    info: [
      { name: "Question", value: prompt },
      { name: "Choices", value: choices?.join(" • ") ?? "Open text" },
    ],
  };
};
export default async function tool({ talkId, prompt, choices }: Input) {
  const data = pollInput(prompt, choices?.length ? "single_select" : "text", choices?.join("\n") ?? "");
  const result = await call("manage_questions", { action: "create", talk_id: talkId, data }, false);
  return question.parse(result.question);
}
