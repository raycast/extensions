import { LoremIpsum } from "lorem-ipsum";
import { TransformSettings, joinLines } from "../types";

export function generateLoremIpsum(kind: "sentence" | "paragraph", count: number, settings: TransformSettings): string {
  const n = Math.max(1, Math.min(100, Math.floor(count || 1)));
  const lorem = new LoremIpsum({
    wordsPerSentence: {
      min: settings.loremIpsumMinWordsPerSentence,
      max: settings.loremIpsumMaxWordsPerSentence,
    },
    sentencesPerParagraph: {
      min: settings.loremIpsumMinSentencesPerParagraph,
      max: settings.loremIpsumMaxSentencesPerParagraph,
    },
  });
  if (kind === "sentence") {
    return joinLines(Array.from({ length: n }, () => lorem.generateSentences(1)));
  }
  return Array.from({ length: n }, () => lorem.generateParagraphs(1)).join("\n\n");
}
