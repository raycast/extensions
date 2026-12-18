import { Action, ActionPanel, Alert, confirmAlert, Detail, Icon, List, Toast, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { deleteUser, getUser, listUsers } from "./api/tscli";
import { failureText } from "./components/DeviceForms";
import { ErrorList } from "./components/ErrorList";
import { relTime } from "./lib/format";
import { User } from "./types";

/**
 * N6 — tailnet users. `list users` / `get user` under `users:read`; delete-user
 * under the batch-B `users` write scope (gated by Write Protection). Invite
 * writes stay in the Admin Console (`/user-invites` is under no OAuth scope).
 * Login names are PII — rendered in memory only, never persisted/logged (NFR-5).
 */
const ADMIN_USERS = "https://login.tailscale.com/admin/users";

async function removeUser(u: User, reload: () => void) {
  const yes = await confirmAlert({
    title: "Delete user?",
    message: `${u.loginName ?? u.id} will be removed AND all their devices deleted from the tailnet. This cannot be undone. Deleting the only owner can lock you out.`,
    icon: Icon.Warning,
    primaryAction: { title: "Delete User", style: Alert.ActionStyle.Destructive },
  });
  if (!yes) return;
  try {
    await deleteUser(u.id);
    await showToast({ style: Toast.Style.Success, title: "User deleted", message: u.loginName ?? u.id });
    reload();
  } catch (e) {
    await showToast({ style: Toast.Style.Failure, title: "Delete failed", message: failureText(e) });
  }
}

export default function Users() {
  const { data, isLoading, error, revalidate } = usePromise(() => listUsers(), []);
  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Users" />;
  const users = data ?? [];
  const reload = () => void revalidate();
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter users…">
      <List.Section title={`Users · ${users.length}`}>
        {users.map((u) => (
          <List.Item
            key={u.id}
            title={u.displayName || u.loginName || u.id}
            subtitle={[u.role, u.status, `${u.deviceCount ?? 0} device(s)`].filter(Boolean).join(" · ")}
            icon={u.currentlyConnected ? Icon.PersonCircle : Icon.Person}
            accessories={u.currentlyConnected ? [{ text: "connected" }] : undefined}
            keywords={[u.loginName ?? "", u.id]}
            actions={
              <ActionPanel>
                <Action.Push title="User Detail" icon={Icon.Eye} target={<UserDetail userId={u.id} fallback={u} />} />
                {u.loginName && (
                  <Action.CopyToClipboard title="Copy Login Name" content={u.loginName} icon={Icon.Clipboard} />
                )}
                <Action
                  title="Delete User"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => removeUser(u, reload)}
                />
                <Action.OpenInBrowser title="Open in Admin Console" url={ADMIN_USERS} icon={Icon.Globe} />
              </ActionPanel>
            }
          />
        ))}
        {users.length === 0 && <List.Item title="No users" icon={Icon.Info} />}
      </List.Section>
    </List>
  );
}

function UserDetail({ userId, fallback }: { userId: string; fallback: User }) {
  const { data, isLoading, error } = usePromise(() => getUser(userId), []);
  if (error) return <Detail markdown={`## User detail error\n\n\`${String(error)}\``} />;
  const u = data ?? fallback;
  const md = [
    `# ${u.displayName || u.loginName || u.id}`,
    "",
    `- Login: ${u.loginName ?? "—"}`,
    `- ID: \`${u.id}\``,
    `- Role: ${u.role ?? "—"} · Type: ${u.type ?? "—"}`,
    `- Status: ${u.status ?? "—"}`,
    `- Devices: ${u.deviceCount ?? 0}`,
    `- Currently connected: ${u.currentlyConnected ? "yes" : "no"}`,
    `- Last seen: ${u.lastSeen ?? "—"}${u.lastSeen ? ` (${relTime(u.lastSeen)})` : ""}`,
    `- Created: ${u.created ?? "—"}`,
    "",
    "_Data via tscli / Tailscale API._",
  ].join("\n");
  return (
    <Detail
      markdown={isLoading && !data ? `# ${u.id}\n\nLoading…` : md}
      actions={
        <ActionPanel>
          {u.loginName && (
            <Action.CopyToClipboard title="Copy Login Name" content={u.loginName} icon={Icon.Clipboard} />
          )}
          <Action.CopyToClipboard title="Copy User ID" content={u.id} icon={Icon.Clipboard} />
          <Action.OpenInBrowser title="Open in Admin Console" url={ADMIN_USERS} icon={Icon.Globe} />
        </ActionPanel>
      }
    />
  );
}
