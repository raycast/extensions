import { getClient } from "../lib/automatio";

type Input = {
  /** What to search for, in the words a person would type into a search engine. */
  query: string;
  /** Two-letter ISO country code, for example "de". Only for searches about one country or region. */
  country?: string;
  /** Two-letter ISO language code of the results, for example "de". Only when the search is not in English. */
  language?: string;
};

export default async function (input: Input) {
  return { results: await getClient().searchWeb(input) };
}
