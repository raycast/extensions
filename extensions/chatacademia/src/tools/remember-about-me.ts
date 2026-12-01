import { rememberAboutMe } from "../lib/api";

type Input = {
  /** One fact the user explicitly asked ChatAcademia to remember about themselves, in their words (e.g. "I am a PhD student in ecology"). */
  fact: string;
};

export const confirmation = async (input: Input) => ({
  message: "Save this to your ChatAcademia profile?",
  info: [{ name: "Fact", value: input.fact }],
});

/**
 * Save one fact about the user (role, field, preference) to their ChatAcademia profile. Only call it when the user explicitly asks ChatAcademia to remember something. Free.
 */
export default async function tool(input: Input) {
  return rememberAboutMe(input.fact);
}
