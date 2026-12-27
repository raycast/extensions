import { askForModel } from '../lib/ask';

type Input = {
  /** Two-letter office codes out of US, EM (European Union), GB, DE, TR, JP, CN, KR, IN, AU, CA, BR and CH. */
  offices: string[];
  /** Number of Nice classes, from 1 to 45. 1 if left out. */
  classes?: number;
  /** Madrid only: true if the mark is in color, which has a higher basic fee. */
  color_mark?: boolean;
  /** Also give the total of one Madrid application for these offices. */
  madrid?: boolean;
  /** Madrid only: true if the office of origin is also bound by the Madrid Agreement. Needs the user's API key. */
  origin_agreement_state?: boolean;
};

/**
 * Gives the official trademark filing fees of up to 13 offices and the cost of one WIPO Madrid application for them,
 * with the source and the date of each tariff. Attorney fees are not included.
 */
export default function tool(input: Input) {
  return askForModel('official_fees', input);
}
