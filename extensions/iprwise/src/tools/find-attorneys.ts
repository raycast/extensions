import { askForModel } from '../lib/ask';

type Input = {
  /** Country name in English or two-letter ISO code, for example "Viet Nam" or "VN". */
  country: string;
  /** Kind of work. "any" if the user has not said it; "patent" includes European patent attorneys. */
  practice?: 'any' | 'trademark' | 'patent' | 'european_patent';
  /** City name in English. Needs the user's API key, so leave it out unless the user names a city. */
  city?: string;
  /** Number of entries, from 1 to 25. 10 if left out; more than 10 needs the user's API key. */
  limit?: number;
  /** Skip this many directory records, to read on after an earlier answer. Needs the user's API key. */
  offset?: number;
};

/** Lists IP attorneys and firms in a country, verified IPRwise members first, with links to their profiles. */
export default function tool(input: Input) {
  return askForModel('find_attorneys', input);
}
