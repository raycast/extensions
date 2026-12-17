import { Action, ActionPanel, Alert, confirmAlert, Icon, List, Toast, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { deleteWebhook, getWebhook, listWebhooks } from "./api/tscli";
import { WebhookCreateForm, WebhookEditForm } from "./components/AdminForms";
import { failureText } from "./components/DeviceForms";
import { ErrorList } from "./components/ErrorList";
import { RecordDetail } from "./components/RecordDetail";
import { recordLabel, shortId } from "./lib/format";
import { ApiRecord } from "./types";

/**
 * N10 — tailnet webhooks. Read (`list/get webhook`, webhooks:read batch A) + M3
 * write (create/update/rotate/delete, batch-B `webhooks` scope — user-granted).
 * Writes gated by adapter assertWritable; delete uses confirmAlert (FR-C3).
 * Verified empty list returns bare `null`; item shape unverified → honest KV detail.
 */
const ADMIN_WEBHOOKS = "https://login.tailscale.com/admin/settings/webhooks";

async function removeWebhook(w: ApiRecord, reload: () => void) {
  const yes = await confirmAlert({
    title: "Delete webhook?",
    message: `${recordLabel(w)} will stop receiving events. This cannot be undone.`,
    icon: Icon.Warning,
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
  if (!yes || !w.id) return;
  try {
    await deleteWebhook(w.id);
    await showToast({ style: Toast.Style.Success, title: "Webhook deleted" });
    reload();
  } catch (e) {
    await showToast({ style: Toast.Style.Failure, title: "Delete failed", message: failureText(e) });
  }
}

export default function Webhooks() {
  const { data, isLoading, error, revalidate } = usePromise(() => listWebhooks(), []);
  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Webhooks" />;
  const items = data ?? [];
  const reload = () => void revalidate();
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter webhooks…">
      <List.Section title={`Webhooks · ${items.length}`}>
        {items.map((w, i) => (
          <List.Item
            key={w.id ?? String(i)}
            title={recordLabel(w)}
            subtitle={w.id ? shortId(w.id) : undefined}
            icon={Icon.Link}
            actions={
              <ActionPanel>
                {w.id && (
                  <Action.Push
                    title="Webhook Detail"
                    icon={Icon.Eye}
                    target={
                      <RecordDetail
                        title="Webhook"
                        id={w.id}
                        fallback={w}
                        fetcher={getWebhook}
                        adminUrl={ADMIN_WEBHOOKS}
                      />
                    }
                  />
                )}
                {w.id && (
                  <Action.Push
                    title="Edit / Rotate"
                    icon={Icon.Pencil}
                    target={<WebhookEditForm id={w.id} current={w} onSaved={reload} />}
                  />
                )}
                <Action.Push title="Create Webhook" icon={Icon.Plus} target={<WebhookCreateForm onSaved={reload} />} />
                {w.id && (
                  <Action
                    title="Delete Webhook"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={() => removeWebhook(w, reload)}
                  />
                )}
                <Action.OpenInBrowser title="Open in Admin Console" url={ADMIN_WEBHOOKS} icon={Icon.Globe} />
              </ActionPanel>
            }
          />
        ))}
        {items.length === 0 && (
          <List.Item
            title="No webhooks configured"
            subtitle="Create one (batch-B webhooks write scope required)"
            icon={Icon.Info}
            actions={
              <ActionPanel>
                <Action.Push title="Create Webhook" icon={Icon.Plus} target={<WebhookCreateForm onSaved={reload} />} />
                <Action.OpenInBrowser title="Open in Admin Console" url={ADMIN_WEBHOOKS} icon={Icon.Globe} />
              </ActionPanel>
            }
          />
        )}
      </List.Section>
    </List>
  );
}
