import { Clipboard, getSelectedText } from "@raycast/api";
import { useEffect, useRef, useState } from "react";

const MAX_SELECTION_LENGTH = 60;

export function useInitialSearch(fallbackText?: string | null, useSelection = true): [string, (text: string) => void] {
  const [query, setQuery] = useState(fallbackText ?? "");
  const hasTyped = useRef(false);

  useEffect(() => {
    if (fallbackText || !useSelection) return;
    (async () => {
      // When Raycast can't read the selection directly, it copies it instead, and with nothing selected that returns
      // whatever is already on the clipboard. So text identical to the clipboard is treated as stale. The clipboard
      // is read first because the copy briefly replaces it.
      const clipboard = await Clipboard.readText().catch(() => undefined);
      const selection = (await getSelectedText()).trim();
      const usable = selection.length <= MAX_SELECTION_LENGTH && !selection.includes("\n");
      if (selection && usable && selection !== clipboard?.trim() && !hasTyped.current) setQuery(selection);
    })().catch(() => undefined);
  }, []);

  function onChange(text: string) {
    if (text !== query) hasTyped.current = true;
    setQuery(text);
  }

  return [query, onChange];
}
