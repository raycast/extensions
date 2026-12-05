import { List, getSelectedText } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";

import { ConvertTime } from "./convert-time";

// Longer than any timestamp or log line worth reading; a whole page selected is a mistake.
const MAX = 500;

// Select a timestamp (or a log line with one) in any app, run this, and Meantime
// opens already reading it.
export default function Command() {
  const [text, setText] = useState<string>();

  useEffect(() => {
    getSelectedText()
      .then((selected) => setText(selected.trim().slice(0, MAX)))
      .catch(async (error: unknown) => {
        // Keep going with now; the toast carries the real reason (nothing selected,
        // no Accessibility permission, an app that won't share its selection).
        setText("");
        await showFailureToast(error, { title: "Couldn't read the selection, showing now" });
      });
  }, []);

  if (text === undefined) return <List isLoading />;
  return <ConvertTime initial={text} />;
}
