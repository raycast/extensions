import { fetchTranslationForAI, findDictionary, getSupportedPairs } from "../aiContext";

type Input = {
  /**
   * The single word or short expression to translate, in the source language, for example "table" or "make up".
   */
  word: string;
  /**
   * The language the word is written in, named in English, for example "English", "French" or "Spanish". Infer it from the word when the user doesn't say. Leave empty only when you can't tell.
   */
  from?: string;
  /**
   * The language to translate into, named in English, for example "English", "French" or "Spanish". Leave empty only when the user doesn't say, to use their current dictionary.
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
