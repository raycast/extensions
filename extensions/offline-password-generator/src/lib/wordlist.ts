import { EFF_SHORT_WORDLIST_2, EFF_SHORT_WORDLIST_2_ATTRIBUTION } from "./eff-short-wordlist-2";

export type WordListDefinition = {
  id: string;
  language: string;
  languageLabel: string;
  title: string;
  source: string;
  license: string;
  rtl: boolean;
  load: () => readonly string[];
};

const REGISTRY = new Map<string, WordListDefinition>();

export function registerWordList(definition: WordListDefinition): void {
  REGISTRY.set(definition.id, definition);
}

registerWordList({
  id: "eff-short-2",
  language: "en",
  languageLabel: "English",
  title: EFF_SHORT_WORDLIST_2_ATTRIBUTION.title,
  source: EFF_SHORT_WORDLIST_2_ATTRIBUTION.source,
  license: EFF_SHORT_WORDLIST_2_ATTRIBUTION.license,
  rtl: false,
  load: () => EFF_SHORT_WORDLIST_2,
});

export function getWordList(id: string): WordListDefinition | null {
  return REGISTRY.get(id) ?? null;
}

export function loadWordList(id: string): readonly string[] | null {
  const definition = getWordList(id);
  return definition ? definition.load() : null;
}

export function availableWordLists(): readonly WordListDefinition[] {
  return [...REGISTRY.values()];
}
