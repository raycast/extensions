import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useStore } from "../hooks/useStore";
import Recovery from "./recovery";

/**
 * While the notes cannot be read, shows Recovery in place of a command's screen, so nothing is
 * saved over them. With `keepOpen`, a screen that is already up stays up when the notes become
 * unreadable under it: what was typed into it would go with it, and a save from it is refused
 * like any other.
 */
export default function StoreGate({ children, keepOpen = false }: { children: ReactNode; keepOpen?: boolean }) {
  const store = useStore();
  const readable = store.status !== "unreadable";
  const [opened, setOpened] = useState(readable);
  useEffect(() => {
    if (readable) {
      setOpened(true);
    }
  }, [readable]);
  return readable || (keepOpen && opened) ? <>{children}</> : <Recovery reason={store.reason} />;
}
