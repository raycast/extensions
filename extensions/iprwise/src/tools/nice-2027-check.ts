import { askForModel } from '../lib/ask';

type Input = {
  /** Goods and services, up to 200, one term per entry and in the exact wording. A comma stays inside a term. */
  terms: string[];
};

/**
 * Checks goods and services terms against the 2027 version of the Nice Classification (NCL 13-2027, in force from
 * 1 January 2027): new, deleted, reworded, unchanged or not in the list, with class and 2027 wording.
 */
export default function tool(input: Input) {
  return askForModel('nice_2027_check', input);
}
