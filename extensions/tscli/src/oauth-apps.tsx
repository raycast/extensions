import { Action, ActionPanel, Alert, confirmAlert, Icon, List, Toast, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { deleteOAuthApp, getOAuthApp, listOAuthApps } from "./api/tscli";
import { OAuthAppCreateForm, OAuthAppEditForm } from "./components/AdminForms";
import { failureText } from "./components/DeviceForms";
import { ErrorList } from "./components/ErrorList";
import { RecordDetail } from "./components/RecordDetail";
import { recordLabel, shortId } from "./lib/format";
import { ApiRecord } from "./types";

/**
 * N11 — tailnet OAuth apps. Read (`list/get oauth-app`, oauth_apps:read batch A;
 * verified {oauthApps:[…]} wrapper) + M3 write (create/update/delete, batch-B
 * `oauth_apps` scope — user-granted). Writes gated by adapter assertWritable;
 * delete uses confirmAlert (FR-C3). Item shape unverified → honest KV detail.
 */
const ADMIN_OAUTH = "https://login.tailscale.com/admin/settings/oauth";

async function removeOAuthApp(a: ApiRecord, reload: () => void) {
  const yes = await confirmAlert({
    title: "Delete OAuth app?",
    message: `${recordLabel(a)} and its credentials will be revoked. This cannot be undone.`,
    icon: Icon.Warning,
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
  if (!yes || !a.id) return;
  try {
    await deleteOAuthApp(a.id);
    await showToast({ style: Toast.Style.Success, title: "OAuth app deleted" });
    reload();
  } catch (e) {
    await showToast({ style: Toast.Style.Failure, title: "Delete failed", message: failureText(e) });
  }
}

export default function OAuthApps() {
  const { data, isLoading, error, revalidate } = usePromise(() => listOAuthApps(), []);
  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="OAuth Apps" />;
  const items = data ?? [];
  const reload = () => void revalidate();
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter OAuth apps…">
      <List.Section title={`OAuth Apps · ${items.length}`}>
        {items.map((a, i) => (
          <List.Item
            key={a.id ?? String(i)}
            title={recordLabel(a)}
            subtitle={a.id ? shortId(a.id) : undefined}
            icon={Icon.AppWindow}
            actions={
              <ActionPanel>
                {a.id && (
                  <Action.Push
                    title="OAuth App Detail"
                    icon={Icon.Eye}
                    target={
                      <RecordDetail
                        title="OAuth App"
                        id={a.id}
                        fallback={a}
                        fetcher={getOAuthApp}
                        adminUrl={ADMIN_OAUTH}
                      />
                    }
                  />
                )}
                {a.id && (
                  <Action.Push
                    title="Edit OAuth App"
                    icon={Icon.Pencil}
                    target={<OAuthAppEditForm id={a.id} current={a} onSaved={reload} />}
                  />
                )}
                <Action.Push
                  title="Create OAuth App"
                  icon={Icon.Plus}
                  target={<OAuthAppCreateForm onSaved={reload} />}
                />
                {a.id && (
                  <Action
                    title="Delete OAuth App"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={() => removeOAuthApp(a, reload)}
                  />
                )}
                <Action.OpenInBrowser title="Open in Admin Console" url={ADMIN_OAUTH} icon={Icon.Globe} />
              </ActionPanel>
            }
          />
        ))}
        {items.length === 0 && (
          <List.Item
            title="No OAuth apps"
            subtitle="Create one (batch-B oauth_apps write scope required)"
            icon={Icon.Info}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Create OAuth App"
                  icon={Icon.Plus}
                  target={<OAuthAppCreateForm onSaved={reload} />}
                />
                <Action.OpenInBrowser title="Open in Admin Console" url={ADMIN_OAUTH} icon={Icon.Globe} />
              </ActionPanel>
            }
          />
        )}
      </List.Section>
    </List>
  );
}
