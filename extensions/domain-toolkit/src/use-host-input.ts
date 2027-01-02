import { Clipboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { parseHost } from "./lib";

/**
 * Search bar text, prefilled from the argument or clipboard, and the debounced host in it. The clipboard may hold a
 * secret that looks like a host name, so its content is only looked up after `confirm`.
 */
export function useHostInput(initial?: string) {
  const [text, setText] = useState(initial ?? "");
  const [host, setHost] = useState(() => parseHost(initial ?? ""));
  const [unconfirmed, setUnconfirmed] = useState<string>();

  useEffect(() => {
    if (initial) return;
    Clipboard.readText().then((clip) => {
      const found = parseHost(clip ?? "");
      if (!found) return;
      // Do not overwrite what was typed in the meantime.
      setText((current) => current || found);
      setUnconfirmed(found);
    });
  }, []);

  const suggestion = text && text === unconfirmed ? text : undefined;

  useEffect(() => {
    // Any edit makes the text the user's own.
    if (unconfirmed && text && text !== unconfirmed) setUnconfirmed(undefined);
    const timer = setTimeout(() => setHost(suggestion ? undefined : parseHost(text)), 600);
    return () => clearTimeout(timer);
  }, [text, suggestion]);

  const confirm = () => {
    setUnconfirmed(undefined);
    setHost(parseHost(text));
  };

  return { text, setText, host, suggestion, confirm };
}
