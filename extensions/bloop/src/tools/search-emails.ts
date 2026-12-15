import * as bloop from "../lib/bloop";
import { brief, limit } from "../lib/ai";

type Input = {
  /**
   * What to look for, in plain words: who sent it, words in the subject or text, and times.
   * For example "invoice from Stripe this month", "Ada last week", "flight confirmation".
   */
  query: string;
  /** How many emails at most, 1 to 50. Defaults to 20. */
  limit?: number;
};

/**
 * Searches every account's mail in Bloop and returns the matching emails, newest first, each with its id,
 * sender, subject, date and a short preview. Use read-email with an id for the whole text.
 */
export default async function tool(input: Input) {
  return (await bloop.searchEmails(input.query, limit(input.limit))).map(brief);
}
