import { Action, ActionPanel, Detail, Icon, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { previewMigration } from "../lib/migration-preview";
import { loadExtensionSchema } from "../lib/raycast";
import { Scope, scopeDisplayName } from "../lib/scope";
import { commit } from "./commit";

async function load(scope: Scope, groups: string[] | undefined) {
  const { schema } = await loadExtensionSchema(scope.fileKind);
  return previewMigration(scope.path, schema, scope.fileKind, groups);
}

export interface MigrationPreviewProps {
  scope: Scope;
  /** Migration groups to apply; all when omitted. */
  groups?: string[];
  onDidChange?: () => void;
}

export function MigrationPreview({ scope, groups, onDidChange }: MigrationPreviewProps) {
  const { pop } = useNavigation();
  const { data, isLoading, error, revalidate } = usePromise(load, [scope, groups]);

  const lines = [`# Migrate to OpenCode V2`, "", `**File:** ${scopeDisplayName(scope)}`, ""];
  if (error) {
    lines.push(`Couldn't prepare the migration: ${error.message}`);
  } else if (data && data.changes.length === 0) {
    lines.push("Nothing to migrate — this file has no outdated settings that can be converted automatically.");
  } else if (data) {
    lines.push(
      "The new settings mean exactly what OpenCode already reads from the old ones, so behavior doesn't change. Comments elsewhere in the file are kept, and a backup is saved first.",
      "",
      "### What Changes",
      "",
      ...data.groups.map((g) => `- ${g.title}`),
      "",
    );
    if (data.notes.length > 0) {
      lines.push("### Notes", "", ...data.notes.map((n) => `- \`${n.path}\`: ${n.message}`), "");
    }
    if (data.newIssues.length > 0) {
      lines.push(
        "> ❗ The migrated file wouldn't pass OpenCode's schema, so it can't be applied automatically:",
        ...data.newIssues.map((i) => `> - \`${i.label}\`: ${i.message}`),
        "",
      );
    }
    lines.push(`### Diff (+${data.diff.added} −${data.diff.removed})`, "", "```diff", data.diff.text, "```");
  }

  async function apply() {
    if (!data) return;
    const saved = await commit(scope, data.changes, "Migrated to OpenCode V2", {
      expected: data.version,
      onStale: revalidate,
    });
    if (saved) {
      onDidChange?.();
      pop();
    }
  }

  const canApply = Boolean(data && data.changes.length > 0 && data.newIssues.length === 0 && !scope.readOnly);
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Migration Preview"
      markdown={lines.join("\n")}
      actions={
        <ActionPanel>
          {error && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          {canApply && <Action title="Apply Migration" icon={Icon.Check} onAction={apply} />}
          {data && <Action.CopyToClipboard title="Copy Diff" content={data.diff.text} />}
        </ActionPanel>
      }
    />
  );
}
