import { askForModel } from "../lib/ask";

type Input = {
  /** International registration number, for example "1823456". Either irn or office is needed. */
  irn?: string;
  /**
   * Two-letter code of the refusing office, for example "US", "EM" (European Union) or "CN". If left out with an irn,
   * the newest open refusal is shown.
   */
  office?: string;
  /**
   * Date of the WIPO notification as YYYY-MM-DD. Only if the user has given it, never fill it in yourself. With an irn
   * it can be left out: the date on record is then used.
   */
  notification_date?: string;
  /** Refused goods and services, up to 20, one term per entry. A comma stays inside a term. */
  refused_terms?: string[];
  /** Language code for accepted wording, for example "tr", "de" or "zh". */
  target_language?: string;
};

/**
 * Prepares the reply to a Madrid provisional refusal: last day, refused terms, local agent and power of attorney rules,
 * local attorneys and links to the notice. The order of the days in the answer matters: the earliest comes first.
 */
export default function tool(input: Input) {
  return askForModel("madrid_refusal_pack", input);
}
