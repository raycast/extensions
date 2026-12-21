import { useEffect, useRef, useState } from "react";
import { useCachedPromise } from "@raycast/utils";
import { fetchWordReferenceText, getWordReferenceUrl } from "../wordreference";

const previewSettleDelay = 400;

class TranslationUnavailableError extends Error {
  constructor(readonly markdown: string) {
    super("Translation unavailable");
  }
}

export function useWordTranslation({
  word,
  dictionary,
  waitForSelectionToSettle = false,
}: {
  word: string;
  dictionary: string;
  waitForSelectionToSettle?: boolean;
}) {
  const abortable = useRef<AbortController>(null);
  const hasSettled = useHasSettled(waitForSelectionToSettle ? previewSettleDelay : 0);
  const { data, isLoading, error } = useCachedPromise(
    async (dictionaryKey: string, text: string) => {
      const { formatTranslationMarkdown } = await import("../translation");
      const response = await fetchWordReferenceText(
        getWordReferenceUrl(dictionaryKey, text),
        abortable.current?.signal,
      );
      const markdown = formatTranslationMarkdown(text, response);
      if (response.type === "error") {
        throw new TranslationUnavailableError(markdown);
      }
      return markdown;
    },
    [dictionary, word],
    { abortable, execute: hasSettled, onError: reportNothing },
  );

  return {
    markdown: data ?? getErrorMarkdown(error),
    isLoading: isLoading || (!data && !error),
    url: getWordReferenceUrl(dictionary, word),
  };
}

function useHasSettled(delay: number): boolean {
  const [hasSettled, setHasSettled] = useState(delay === 0);
  useEffect(() => {
    if (delay === 0) {
      return;
    }
    const timer = setTimeout(() => setHasSettled(true), delay);
    return () => clearTimeout(timer);
  }, [delay]);
  return hasSettled;
}

function getErrorMarkdown(error: Error | undefined): string | undefined {
  if (!error) {
    return undefined;
  }
  return error instanceof TranslationUnavailableError
    ? error.markdown
    : `# Translation unavailable\n\nWordReference could not be reached: ${error.message}`;
}

function reportNothing() {
  return undefined;
}
