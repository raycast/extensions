import {
  CachedRecentSearch,
  describeDictionary,
  getCachedRecentSearches,
  getPreferredDictionary,
  isDictionary,
} from "../aiContext";
import { parseSearchTranslations } from "../search";
import { fetchWordReferenceText, getDictionaryForLanguage, getWordReferenceAutocompleteUrl } from "../wordreference";
import { toWordUri } from "../wordUri";

type Input = {
  /**
   * The word the user is typing after the mention.
   */
  query: string;
};

const maxResults = 10;

export default async function tool(input: Input) {
  const query = input.query.trim();
  if (!query) {
    return getCachedRecentSearches().slice(0, maxResults).map(toMentionItem);
  }
  const dictionary = getPreferredDictionary();
  const response = await fetchWordReferenceText(getWordReferenceAutocompleteUrl(dictionary, query));
  if (response.type === "error") {
    throw new Error(`WordReference search failed with HTTP ${response.status}.`);
  }
  return parseSearchTranslations(response.body, query)
    .slice(0, maxResults)
    .map(({ word, lang }) => {
      const resultDictionary = getDictionaryForLanguage(dictionary, lang);
      return toMentionItem({ word, dictionary: isDictionary(resultDictionary) ? resultDictionary : dictionary });
    });
}

function toMentionItem({ word, dictionary }: CachedRecentSearch) {
  return {
    title: word,
    description: `WordReference ${describeDictionary(dictionary)}`,
    uri: toWordUri(dictionary, word),
  };
}
