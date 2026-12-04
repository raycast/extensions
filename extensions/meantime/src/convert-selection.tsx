import { List, Toast, getSelectedText, showToast } from "@raycast/api";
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
      .catch(async () => {
        setText("");
        await showToast({ style: Toast.Style.Failure, title: "No text selected", message: "Showing now instead." });
      });
  }, []);

  if (text === undefined) return <List isLoading />;
  return <ConvertTime initial={text} />;
}
