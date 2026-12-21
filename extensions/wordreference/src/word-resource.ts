import { fetchTranslationForAI, isDictionary } from "./aiContext";
import { parseWordUri } from "./wordUri";

type Input = {
  uri: string;
};

export default async function resource(input: Input) {
  const parsed = parseWordUri(input.uri);
  if (!parsed || !isDictionary(parsed.dictionary)) {
    throw new Error(`Unknown WordReference resource: ${input.uri}`);
  }
  return { text: await fetchTranslationForAI(parsed.dictionary, parsed.word), mimeType: "text/markdown" };
}
