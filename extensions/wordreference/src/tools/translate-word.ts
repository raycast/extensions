import { fetchTranslationForAI, findDictionary, getSupportedPairs } from "../aiContext";

type Input = {
  /**
   * The single word or short expression to translate, in the source language, for example "table" or "make up".
   */
  word: string;
  /**
   * The language of the word, in English, for example "English", "French" or "Spanish". Leave empty to use the user's current dictionary.
   */
  from?: string;
  /**
   * The language to translate into, in English, for example "English", "French" or "Spanish". Leave empty to use the user's current dictionary.
   */
  to?: string;
};

export default async function tool(input: Input): Promise<string> {
  const word = input.word.trim();
  if (!word) {
    throw new Error("Give a word to translate.");
  }
  const dictionary = findDictionary(input.from, input.to);
  if (!dictionary) {
    throw new Error(`WordReference has no dictionary for this pair. Supported pairs: ${getSupportedPairs()}.`);
  }
  return fetchTranslationForAI(dictionary, word);
}
