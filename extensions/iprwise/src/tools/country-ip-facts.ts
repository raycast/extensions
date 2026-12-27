import { askForModel } from '../lib/ask';

type Input = {
  /** Country name in English or two-letter ISO code, for example "Viet Nam" or "VN". */
  country: string;
};

/**
 * Gives the checked IP rules of one country, each with its official source: office, main law, terms, opposition and
 * non-use periods, local agent and power of attorney, filing language, treaties.
 */
export default function tool(input: Input) {
  return askForModel('country_ip_facts', input);
}
