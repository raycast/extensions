import { Action, ActionPanel, Image, List, Keyboard, Toast, showHUD, showToast } from "@raycast/api";
import { glyph } from "./icons";
import { failToast } from "./errors";
import { appUrl, askAi } from "./lib";

export interface RecordHit {
  objectName: string;
  objectLabel: string;
  label: string;
  recordId: string;
}

export async function ask(question: string) {
  try {
    await showToast({ style: Toast.Style.Animated, title: "Starting the conversation…" });
    await askAi(question);
    await showHUD("Conversation created");
  } catch (e) {
    await failToast("Could not start the conversation", e);
  }
}

export function AskAction({ query }: { query: string }) {
  return (
    <Action
      title={`Ask AI: “${query}”`}
      icon={glyph("sparkles")}
      shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
      onAction={() => ask(query)}
    />
  );
}

interface RecordItemProps {
  record: RecordHit;
  query: string;
  icon: Image.ImageLike;
  onOpen: (record: RecordHit) => void;
}

export function RecordItem({ record: r, query, icon, onOpen }: RecordItemProps) {
  const url = appUrl(`/~/${r.objectName}/${r.recordId}`);
  return (
    <List.Item
      icon={icon}
      title={r.label || "Untitled"}
      accessories={[{ tag: r.objectLabel }]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open" icon={glyph("arrow-up-right")} url={url} onOpen={() => onOpen(r)} />
          <Action
            title="Ask AI About This Record"
            icon={glyph("sparkles")}
            shortcut={{ modifiers: ["cmd"], key: "i" }}
            onAction={() =>
              ask(
                `Summarize the record “${r.label}” (${r.objectLabel}, id ${r.recordId}) and suggest useful next actions.`,
              )
            }
          />
          {query ? <AskAction query={query} /> : null}
          <Action.CopyToClipboard
            title="Copy Link"
            icon={glyph("link")}
            content={url}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard
            title="Copy ID"
            icon={glyph("hash")}
            content={r.recordId}
            shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
          />
        </ActionPanel>
      }
    />
  );
}
