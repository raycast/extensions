import { Action, ActionPanel, Alert, confirmAlert, Detail, Icon, List, Toast, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getPolicyText, loadPolicyBackup, prefs, resolveTailnetScope, savePolicyBackup, setPolicy } from "./api/tscli";
import { PolicyEditForm } from "./components/AdminForms";
import { failureText } from "./components/DeviceForms";

/**
 * N8 — Tailnet policy / ACL file. `get policy` returns HuJSON **text** (verified).
 * M3 adds whole-file-replace editing (`set policy`) with an archival guard: the
 * pre-edit text is snapshotted to LocalStorage (savePolicyBackup) before applying,
 * and "Restore Last Backup" rolls back. Write Protection (adapter) gates writes.
 */
export default function PolicyView() {
  const { data, isLoading, error, revalidate } = usePromise(() => getPolicyText(), []);

  if (error) {
    return (
      <List searchBarPlaceholder="Filter policy…">
        <List.Section title="Policy">
          <List.Item
            title="Failed to load policy"
            subtitle={String(error).split("\n")[0]}
            icon={Icon.ExclamationMark}
            actions={
              <ActionPanel>
                <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
              </ActionPanel>
            }
          />
        </List.Section>
      </List>
    );
  }

  if (isLoading) {
    return (
      <List searchBarPlaceholder="Filter policy…">
        <List.Section title="Policy">
          <List.Item title="Loading policy file…" icon={Icon.ArrowClockwise} />
        </List.Section>
      </List>
    );
  }

  const text = data ?? "";
  const lines = text.split("\n");
  const summary = [
    `${lines.length} lines`,
    /\btagOwners\b/.test(text) ? "has tagOwners" : "no tagOwners",
    /\bacls\b/i.test(text) ? "has acls block" : "no acls block",
  ].join(" · ");

  return (
    <Detail
      markdown={`## Access Control file (HuJSON)\n\n${summary}\n\n\`\`\`jsonl\n${text}\n\`\`\``}
      actions={
        <ActionPanel>
          <Action.Push
            title="Edit Policy"
            icon={Icon.Pencil}
            target={<PolicyEditForm current={text} onSaved={() => void revalidate()} />}
          />
          <Action.CopyToClipboard title="Copy Policy File" content={text} icon={Icon.Clipboard} />
          <Action
            title="Restore Last Backup"
            icon={Icon.ArrowClockwise}
            onAction={async () => {
              const backup = await loadPolicyBackup();
              if (!backup) {
                await showToast({
                  style: Toast.Style.Failure,
                  title: "No policy backup",
                  message: "Edit the policy once to create an archive",
                });
                return;
              }
              const current = await resolveTailnetScope();
              if (backup.tailnet !== current) {
                await showToast({
                  style: Toast.Style.Failure,
                  title: "Backup belongs to another tailnet",
                  message: `Archived for ${backup.tailnet ?? "an unknown tailnet"}; active is ${current}. Edit here to create a scoped archive.`,
                });
                return;
              }
              const yes = await confirmAlert({
                title: "Restore archived policy?",
                message: `Whole-file replace with the backup from ${new Date(backup.at).toLocaleString()}. The current policy is archived first.`,
                primaryAction: { title: "Restore", style: Alert.ActionStyle.Destructive },
              });
              if (!yes) return;
              try {
                await savePolicyBackup(text);
                await setPolicy(backup.text);
                await showToast({ style: Toast.Style.Success, title: "Policy restored from backup" });
                void revalidate();
              } catch (e) {
                await showToast({ style: Toast.Style.Failure, title: "Restore failed", message: failureText(e) });
              }
            }}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
          <Action.OpenInBrowser title="Edit in Admin Console" url={policyAdminURL()} icon={Icon.Globe} />
        </ActionPanel>
      }
    />
  );
}

function policyAdminURL(): string {
  const base = prefs().adminConsoleURL?.trim() || "https://login.tailscale.com/admin/machines";
  return base.replace(/\/machines.*$/, "") + "/access-control";
}
