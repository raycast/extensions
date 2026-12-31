import { Detail } from "@raycast/api";
import { useEffect, useState } from "react";
import type { UnreadableRecord } from "./storage/cheatsheetRepository";
import { cheatsheetRepository } from "./storage/raycastRepository";

interface UnreadableViewProps {
  items?: UnreadableRecord[];
}

export default function UnreadableView({ items }: UnreadableViewProps) {
  const [markdown, setMarkdown] = useState(() => (items ? renderUnreadable(items) : "Loading stored records…"));

  useEffect(() => {
    if (items) {
      return;
    }
    void (async () => {
      try {
        const snapshot = await cheatsheetRepository.loadLibrary();
        setMarkdown(renderUnreadable(snapshot.unreadable));
      } catch (error) {
        setMarkdown(`Could not inspect stored records: ${error instanceof Error ? error.message : "Unknown error."}`);
      }
    })();
  }, [items]);

  return <Detail navigationTitle="Unreadable Records" markdown={markdown} />;
}

function renderUnreadable(items: UnreadableRecord[]): string {
  if (items.length === 0) {
    return "# Records that could not be loaded\n\nAll stored records can be read.";
  }
  const lines = items.map(
    (item, index) =>
      `${index + 1}. \`${item.key.replace(/[`\r\n]/gu, " ")}\` — ${item.reason.replace(/[`\r\n]/gu, " ")}`,
  );
  return `# Records that could not be loaded\n\n${items.length} stored item${items.length === 1 ? "" : "s"} could not be read. Nothing has been changed or deleted.\n\n${lines.join("\n")}`;
}
