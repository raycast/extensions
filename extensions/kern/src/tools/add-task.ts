import { addTask } from "../filing";

type Input = {
  /**
   * What the user wants to do, in their own words, with any day, deadline or detail they gave
   * ("call the dentist on Friday about the crown"). Several things in one sentence become several tasks.
   */
  text: string;
};

/** Adds tasks to Kern's Inbox; Kern's own AI files the words (title, notes, dates, labels, priority). */
export default async function tool(input: Input) {
  const { added, notFiled, missed } = await addTask(input.text);
  return {
    where: "Inbox",
    added,
    ...(notFiled ? { not_filed: notFiled } : {}),
    ...(missed.length ? { not_added: missed } : {}),
  };
}
