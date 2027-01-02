import { Clipboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { parseHost } from "./lib";

/** Search bar text, prefilled from the argument or clipboard, and the debounced host in it. */
export function useHostInput(initial?: string) {
  const [text, setText] = useState(initial ?? "");
  const [host, setHost] = useState(() => parseHost(initial ?? ""));

  useEffect(() => {
    if (initial) return;
    Clipboard.readText().then((clip) => {
      const found = parseHost(clip ?? "");
      if (found) setText((current) => current || found);
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setHost(parseHost(text)), 600);
    return () => clearTimeout(timer);
  }, [text]);

  return { text, setText, host };
}
