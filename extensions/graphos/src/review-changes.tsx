import { Action, ActionPanel, Alert, confirmAlert, Detail, Icon, useNavigation } from "@raycast/api";
import { codeBlock } from "./markdown";
import { collectionLabel, type SavedOperation } from "./operation-collections";
import { checkDraft, updateOperation, type OperationDraft } from "./save-operation";
import { useGraphOSWrite } from "./use-graphos-write";

function diff(title: string, before: string, after: string) {
  if (before === after) return "";
  const oldLines = before.split("\n");
  const newLines = after.split("\n");
  const common = Math.min(oldLines.length, newLines.length);
  let start = 0;
  let end = 0;
  while (start < common && oldLines[start] === newLines[start]) start++;
  while (end < common - start && oldLines[oldLines.length - end - 1] === newLines[newLines.length - end - 1]) end++;
  const changes = [
    ...oldLines.slice(start, oldLines.length - end).map((line) => "- " + line),
    ...newLines.slice(start, newLines.length - end).map((line) => "+ " + line),
  ];
  return "## " + title + " · Line " + (start + 1) + "\n\n" + codeBlock(changes.join("\n"), "diff");
}

type Props = { saved: SavedOperation; draft: OperationDraft; onUpdated: (updated: SavedOperation) => void };

export function ReviewChanges({ saved, draft, onUpdated }: Props) {
  const { pop } = useNavigation();
  const { perform, saving } = useGraphOSWrite();
  const revision = saved.currentOperationRevision;
  const destination = [draft.graphRef, collectionLabel(saved.collection), saved.name].join("\n");
  const markdown = [
    codeBlock(destination),
    "− Saved · + Proposed. Only the document and variables change. Studio headers stay intact. Check literal values for secrets.",
    diff("Document", revision.body, draft.query),
    diff("Variables", revision.variables ?? "", draft.variables),
  ]
    .filter(Boolean)
    .join("\n\n");

  function update() {
    return perform("Couldn't update operation", async () => {
      checkDraft(draft, saved.name);
      const confirmed = await confirmAlert({
        title: `Update “${saved.name}” in GraphOS?`,
        message:
          destination +
          "\n\nThis replaces the entire document and variables without running the operation." +
          (saved.collection.isShared ? " Other collection members will see these changes." : ""),
        primaryAction: { title: "Update Saved Operation", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
      const updated = await updateOperation(saved, draft);
      onUpdated(updated);
      pop();
      return "Updated saved operation";
    });
  }

  return (
    <Detail
      navigationTitle="Review Changes"
      isLoading={saving}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Update Saved Operation"
            icon={Icon.SaveDocument}
            style={Action.Style.Destructive}
            onAction={update}
          />
        </ActionPanel>
      }
    />
  );
}
