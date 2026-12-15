import { Action, Alert, confirmAlert, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import fs from "node:fs/promises";
import { getAt, readConfigFile, SCHEMA_URLS } from "../lib/config-file";
import type { Fix, Issue } from "../lib/doctor";
import { contractHome } from "../lib/paths";
import { secretsDir } from "../lib/raycast";
import type { Scope } from "../lib/scope";
import { moveSecretToFile } from "../lib/secrets";
import { commit } from "./commit";
import { MigrationPreview } from "./MigrationPreview";

export async function moveSecret(scope: Scope, jsonPath: (string | number)[]): Promise<boolean> {
  const label = jsonPath.join(".");
  const confirmed = await confirmAlert({
    title: "Move secret to a private file?",
    message: `The value of ${label} will be saved in ${contractHome(secretsDir())} (readable only by you) and replaced with a {file:…} reference. OpenCode reads it from there.`,
    primaryAction: { title: "Move Secret" },
  });
  if (!confirmed) return false;
  const doc = await readConfigFile(scope.path);
  const value = getAt(doc.data, jsonPath);
  if (typeof value !== "string") {
    await showToast({ style: Toast.Style.Failure, title: "The value changed since the check. Reload and try again." });
    return false;
  }
  const move = await moveSecretToFile(value, jsonPath, secretsDir());
  return commit(scope, [move.change], `Secret moved to ${contractHome(move.file)}`);
}

export async function addSchema(scope: Scope): Promise<boolean> {
  return commit(scope, [{ path: ["$schema"], value: SCHEMA_URLS[scope.fileKind], insertAt: 0 }], "Added $schema");
}

export async function renameDir(from: string, to: string): Promise<boolean> {
  const confirmed = await confirmAlert({
    title: `Rename ${contractHome(from)}?`,
    message: `It becomes ${contractHome(to)}. OpenCode reads both names, so nothing else changes.`,
    primaryAction: { title: "Rename", style: Alert.ActionStyle.Default },
  });
  if (!confirmed) return false;
  try {
    await fs.rename(from, to);
    await showToast({ style: Toast.Style.Success, title: `Renamed to ${contractHome(to)}` });
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't rename folder" });
    return false;
  }
}

/** The primary action that fixes an issue, if it has a fix. */
export function FixAction({ issue, onDidChange }: { issue: Issue; onDidChange: () => void }) {
  const fix: Fix | undefined = issue.fix;
  if (!fix) return null;
  const after = (ok: boolean) => {
    if (ok) onDidChange();
  };
  switch (fix.type) {
    case "migrate":
      return (
        <Action.Push
          title="Review Migration…"
          icon={Icon.Wand}
          target={<MigrationPreview scope={issue.scope} groups={fix.groups} onDidChange={onDidChange} />}
        />
      );
    case "move-secret":
      return (
        <Action
          title="Move Secret to Private File"
          icon={Icon.Key}
          onAction={async () => after(await moveSecret(issue.scope, fix.path))}
        />
      );
    case "add-schema":
      return (
        <Action
          title="Add Schema Reference"
          icon={Icon.Plus}
          onAction={async () => after(await addSchema(issue.scope))}
        />
      );
    case "rename-dir":
      return (
        <Action
          title="Rename Folder"
          icon={Icon.Folder}
          onAction={async () => after(await renameDir(fix.from, fix.to))}
        />
      );
  }
}
