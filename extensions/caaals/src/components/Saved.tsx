import { Action, ActionPanel, Detail, Icon, popToRoot } from "@raycast/api";
import { withReceipt } from "../receipts";

/** What a form saved, and how to take it back when it can be put back exactly. */
export interface SavedChange {
  title: string;
  line?: string;
  undo?: () => Promise<void>;
  undone?: string;
}

/**
 * Where a form ends once it has saved. It is pushed on top of the form, so the
 * receipt's Undo is still there to press and Esc goes back to the form. Undo
 * returns to the form too: `onUndone` is the form's to pop it.
 */
export function Saved({ change, onUndone }: { change: SavedChange; onUndone: () => void }) {
  const undo = change.undo;
  return (
    <Detail
      markdown={[`# ${change.title}`, change.line].filter(Boolean).join("\n\n")}
      actions={
        <ActionPanel>
          <Action title="Done" icon={Icon.Checkmark} onAction={() => popToRoot()} />
          {undo && (
            <Action
              title="Undo"
              icon={Icon.Undo}
              shortcut={{ modifiers: ["cmd"], key: "z" }}
              onAction={() =>
                withReceipt("Undoing", "Couldn't undo that", async () => {
                  await undo();
                  onUndone();
                  return { title: change.undone ?? "Undone" };
                })
              }
            />
          )}
        </ActionPanel>
      }
    />
  );
}
