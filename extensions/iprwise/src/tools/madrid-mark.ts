import { askForModel } from '../lib/ask';

type Input = {
  /** International registration number, for example "1823456". Preferred over query. */
  irn?: string;
  /** First letters of the mark, 2 to 80 characters, when the number is not known. */
  query?: string;
  /** Number of results, from 1 to 20. 10 if left out; more than 10 needs the user's API key. */
  limit?: number;
};

/**
 * Looks up an international (Madrid) trademark registration by number, or searches by mark name: holder,
 * representative, dates, classes, designated offices, provisional refusals and their reply days.
 */
export default function tool(input: Input) {
  return askForModel('madrid_mark', input);
}
