import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { capabilities } from "../../lib/actions/convert-flows";
import { reviewFolder } from "../../lib/actions/organize-flows";
import { allRules } from "../../lib/actions/workflow-flows";
import type { Preferences } from "../../lib/prefs";
import { type DryRunStep, dryRunWorkflow, type SyncPreviewItem } from "../../lib/workflows/dryrun";
import { raycastStorage } from "../../lib/storage/kv";
import { createSyncOriginStore } from "../../lib/workflows/sync-origins";
import type { Workflow } from "../../lib/workflows/types";
import { tildePath } from "../../lib/actions/paths";

const CHANGE_LABEL: Record<SyncPreviewItem["kind"], string> = {
  copy: "Copy",
  replace: "Replace",
  remove: "Remove",
  "copy-both": "Keep both",
  skip: "Leave alone",
};
const MAX_CHANGES = 100;

/** A Sync step's changes, item by item, for each folder. */
function changesMarkdown(changes: NonNullable<DryRunStep["changes"]>): string[] {
  return changes.flatMap((c) => [
    "",
    `**${tildePath(c.folder)} → ${tildePath(c.dest)}**`,
    "",
    ...(c.items.length ? [] : ["Already in sync"]),
    ...c.items
      .slice(0, MAX_CHANGES)
      .map((i) => `- ${CHANGE_LABEL[i.kind]} \`${i.rel}\`${i.reason ? ` (${i.reason})` : ""}`),
    ...(c.items.length > MAX_CHANGES ? [`- …and ${c.items.length - MAX_CHANGES} more`] : []),
  ]);
}

/** Shows what each step would do to the selected files. Nothing is changed. */
export function DryRunView({
  paths,
  workflow,
  inputs,
  prefs,
  onRun,
}: {
  paths: string[];
  workflow: Workflow;
  inputs: Record<string, string>;
  prefs: Preferences;
  onRun?: () => void;
}) {
  const { data, isLoading, error } = usePromise(
    async () =>
      dryRunWorkflow(paths, workflow, {
        caps: await capabilities(prefs),
        rules: await allRules(),
        inputs,
        reviewDir: reviewFolder(),
        origins: await createSyncOriginStore(raycastStorage).read(),
      }),
    [],
    { onError: () => undefined },
  );
  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      navigationTitle={`Dry Run: ${workflow.name}`}
      searchBarPlaceholder={`${paths.length} files in · nothing will change`}
    >
      {error && (
        <List.EmptyView icon={Icon.Warning} title="Couldn't simulate the workflow" description={error.message} />
      )}
      {(data ?? []).map((s) => (
        <List.Item
          key={s.index}
          title={`${s.index + 1}. ${s.label}`}
          icon={
            s.destructive
              ? { source: Icon.Trash, tintColor: Color.Red }
              : { source: Icon.Circle, tintColor: s.changed ? Color.Blue : Color.SecondaryText }
          }
          accessories={[{ text: `${s.inputs} → ${s.outputs.length}` }]}
          detail={
            <List.Item.Detail
              markdown={[
                `**${s.label}**`,
                ...s.notes.map((n) => `> ${n}`),
                ...changesMarkdown(s.changes ?? []),
                "",
                ...s.outputs.slice(0, 60).map((p) => `- ${basename(p)}  \n  <sub>${tildePath(p)}</sub>`),
                ...(s.outputs.length > 60 ? [`- …and ${s.outputs.length - 60} more`] : []),
              ].join("\n")}
            />
          }
          actions={
            onRun && (
              <ActionPanel>
                <Action title="Run for Real" icon={Icon.Play} onAction={onRun} />
              </ActionPanel>
            )
          }
        />
      ))}
    </List>
  );
}
