import { Cache } from "@raycast/api";
import { useState } from "react";
import { Language, languages } from "./runner";

const selections = new Cache();

// Read synchronously: a late restore must not change the language while someone is typing.
export function useLanguage(key: "expression" | "snippet", initial?: Language) {
  const [language, setLanguage] = useState<Language>(() => {
    if (initial) return initial;
    const saved = selections.get(key);
    return saved && Object.hasOwn(languages, saved) ? (saved as Language) : "javascript";
  });

  function choose(value: string) {
    if (!Object.hasOwn(languages, value)) return;
    selections.set(key, value);
    setLanguage(value as Language);
  }
  return [language, choose] as const;
}
