import type { Tool } from "@raycast/api";
import { answer, readShell, withBotd } from "../botd.ts";
import { socketPath } from "../live.ts";

type Input = {
  /** The decision's id, from list-decisions. */
  decision: string;
  /** The id of the option to pick, from the decision's options. */
  option: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const shell = await withBotd(socketPath(), readShell);
  const d = shell.decisions.find((x) => x.request === input.decision);
  const details = d?.details.kind === "approval" ? d.details : undefined;
  return {
    message: "Answer this botd decision?",
    info: [
      { name: "Asks", value: details?.summary ?? input.decision },
      { name: "Answer", value: details?.options.find((o) => o.id === input.option)?.label ?? input.option },
    ],
  };
};

/** Answers an approval by picking one of its options. Questions are answered in the Decisions command. */
export default async function tool(input: Input) {
  return withBotd(socketPath(), async (conn) => {
    const d = (await readShell(conn)).decisions.find((x) => x.request === input.decision);
    if (!d) return "That decision is no longer waiting. It was answered or withdrawn.";
    if (d.details.kind !== "approval") return "That decision is a question. Answer it in botd's Decisions command.";
    if (!d.details.options.some((o) => o.id === input.option)) {
      return `"${input.option}" is not one of its options: ${d.details.options.map((o) => `${o.id} (${o.label})`).join(", ")}.`;
    }
    await answer(conn, d.thread, d.request, { kind: "choose", option: input.option });
    return "Answered.";
  });
}
