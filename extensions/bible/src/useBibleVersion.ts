import { useEffect } from "react";
import { useLocalStorage } from "@raycast/utils";

export const DEFAULT_BIBLE_VERSION = "NLT";

const BIBLE_VERSION_KEY = "bibleVersion";

export function useBibleVersion(initialVersion?: string) {
  const { value, setValue, isLoading } = useLocalStorage(BIBLE_VERSION_KEY, initialVersion);

  // If an initialVersion is provided (e.g., from command arguments),
  // save it to local storage
  useEffect(() => {
    if (initialVersion) {
      setValue(initialVersion);
    }
  }, [initialVersion]);

  // Fall back to the default once loaded. While loading, stay undefined so we
  // don't search with the default before the stored version is known.
  const version = value ?? (isLoading ? undefined : DEFAULT_BIBLE_VERSION);

  return [version, setValue] as const;
}
