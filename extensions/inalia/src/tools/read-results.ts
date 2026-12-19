import { LocalStorage, Tool } from "@raycast/api";
import { inbox, messages, reactions, talks } from "../api";
type Input = {
  /** Numeric id returned by find-talks, not the displayed talk number. */
  talkId: number;
  /** Use feedback for messages and reaction counts, or audience for questions and local triage flags. */
  kind: "feedback" | "audience";
};
export const confirmation: Tool.Confirmation<Input> = async ({ talkId, kind }) => {
  const t = (await talks(false)).find((t) => t.id === talkId);
  if (!t) throw new Error("Talk not found");
  return {
    message: `Share ${kind === "feedback" ? "feedback messages and reactions" : "audience questions and local triage flags"} from ${t.title} with Raycast AI?`,
  };
};
export default async function tool({ talkId, kind }: Input) {
  if (kind === "feedback") return { messages: await messages(talkId), reactions: await reactions(talkId) };
  const marks = JSON.parse((await LocalStorage.getItem<string>(`triage:${talkId}`)) ?? "{}");
  return (await inbox(talkId)).map((q) => ({ ...q, localStatus: marks[q.id] ?? "open" }));
}
