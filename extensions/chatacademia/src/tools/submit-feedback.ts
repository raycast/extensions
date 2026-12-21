import { submitFeedback } from "../lib/api";

type Input = {
  /** Kind of feedback. */
  type: "bug" | "feature" | "improvement" | "question" | "other";
  /** The user's message to the ChatAcademia team, in their words. */
  message: string;
};

export const confirmation = async (input: Input) => ({
  message: "Send this feedback to the ChatAcademia team?",
  info: [
    { name: "Type", value: input.type },
    { name: "Message", value: input.message },
  ],
});

/**
 * Send feedback (bug, feature request, improvement, question or other) from the signed-in user to the ChatAcademia team. Only call it when the user asks to send feedback to ChatAcademia. Free.
 */
export default async function tool(input: Input) {
  return submitFeedback(input.type, `${input.message}\n\n(Sent from Raycast AI)`);
}
