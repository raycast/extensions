import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  environment,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { deleteHook, loadCatalog, saveHook, setHookEnabled } from "./lib/catalog.ts";
import { listHookDeliveryRecords } from "./lib/hooks.ts";
import type { Hook } from "./lib/types.ts";
import { HookForm, hookPayloadDescription } from "./ui/HookForm.tsx";
import { drainLocalEventsSilently, showErrorToast } from "./ui/raycast.ts";

function summarizeTarget(hook: Hook): string {
  switch (hook.target.kind) {
    case "extension":
      return `Extension: ${hook.target.ownerOrAuthorName}/${hook.target.extensionName}/${hook.target.name}`;
    case "deeplink":
      return `Deeplink: ${hook.target.url}`;
    case "shortcut":
      return `Shortcut: ${hook.target.name}`;
    case "applescript":
      return "AppleScript";
    case "shell":
      return "Shell (/bin/zsh)";
  }
}

export default function ManageHooksCommand() {
  const { push, pop } = useNavigation();
  const { data, isLoading, revalidate } = usePromise(async () => {
    await drainLocalEventsSilently();
    const catalog = await loadCatalog(environment.supportPath);
    const deliveries = listHookDeliveryRecords(environment.supportPath);
    return { catalog, deliveries };
  });

  const catalog = data?.catalog;
  const hooks = catalog?.hooks ?? [];
  const issueDeliveries = (data?.deliveries ?? []).filter((d) => d.status === "failed" || d.status === "claimed");

  const openCreateForm = () => {
    if (!catalog) return;
    push(
      <HookForm
        onSave={async (input) => {
          try {
            await saveHook(environment.supportPath, input, catalog.rev);
            await showToast({ style: Toast.Style.Success, title: "Hook Created", message: input.name });
            revalidate();
            pop();
          } catch (err) {
            await showErrorToast("Could Not Create Hook", (err as Error).message);
          }
        }}
      />,
    );
  };

  const openEditForm = (hook: Hook) => {
    if (!catalog) return;
    push(
      <HookForm
        initial={hook}
        onSave={async (input) => {
          try {
            await saveHook(environment.supportPath, input, catalog.rev);
            await showToast({ style: Toast.Style.Success, title: "Hook Updated", message: input.name });
            revalidate();
            pop();
          } catch (err) {
            await showErrorToast("Could Not Update Hook", (err as Error).message);
          }
        }}
      />,
    );
  };

  const handleToggle = async (hook: Hook) => {
    if (!hook.enabled) {
      const confirmed = await confirmAlert({
        title: `Enable "${hook.name}"?`,
        message: `${summarizeTarget(hook)}\n${hookPayloadDescription(hook.target.kind, hook.event)}`,
        primaryAction: { title: "Enable Hook" },
      });
      if (!confirmed) return;
    }
    if (!catalog) return;
    try {
      await setHookEnabled(environment.supportPath, hook.id, !hook.enabled, catalog.rev);
      await showToast({
        style: Toast.Style.Success,
        title: hook.enabled ? "Hook Disabled" : "Hook Enabled",
        message: hook.name,
      });
      revalidate();
    } catch (err) {
      await showErrorToast("Could Not Update Hook", (err as Error).message);
    }
  };

  const handleDelete = async (hook: Hook) => {
    if (!catalog) return;
    const confirmed = await confirmAlert({
      title: `Delete "${hook.name}"?`,
      message: "This hook will no longer run on focus events.",
      primaryAction: { title: "Delete Hook", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    try {
      await deleteHook(environment.supportPath, hook.id, catalog.rev);
      await showToast({ style: Toast.Style.Success, title: "Hook Deleted", message: hook.name });
      revalidate();
    } catch (err) {
      await showErrorToast("Could Not Delete Hook", (err as Error).message);
    }
  };

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search focus hooks..."
      actions={
        <ActionPanel>
          <Action title="Create Focus Hook" icon={Icon.Plus} onAction={openCreateForm} />
        </ActionPanel>
      }
    >
      {hooks.length === 0 && issueDeliveries.length === 0 && !isLoading ? (
        <List.EmptyView
          title="No Focus Hooks"
          description="Create hooks to run Shortcuts, Raycast extensions, deeplinks, AppleScript, or shell scripts on focus events."
          actions={
            <ActionPanel>
              <Action title="Create Focus Hook" icon={Icon.Plus} onAction={openCreateForm} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          <List.Section title="Configured Hooks" subtitle={`${hooks.length}`}>
            {hooks.map((hook) => (
              <List.Item
                key={hook.id}
                title={hook.name}
                subtitle={summarizeTarget(hook)}
                icon={hook.enabled ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
                accessories={[
                  { tag: hook.event },
                  {
                    tag: {
                      value: hook.enabled ? "Enabled" : "Disabled",
                      color: hook.enabled ? Color.Green : Color.SecondaryText,
                    },
                  },
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title={hook.enabled ? "Disable Hook" : "Enable Hook"}
                      icon={hook.enabled ? Icon.XMarkCircle : Icon.CheckCircle}
                      onAction={() => handleToggle(hook)}
                    />
                    <Action title="Edit Hook" icon={Icon.Pencil} onAction={() => openEditForm(hook)} />
                    <Action
                      title="Create Focus Hook"
                      icon={Icon.Plus}
                      shortcut={Keyboard.Shortcut.Common.New}
                      onAction={openCreateForm}
                    />
                    <Action
                      title="Delete Hook"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => handleDelete(hook)}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>

          {issueDeliveries.length > 0 && (
            <List.Section title="Failed & Interrupted Deliveries" subtitle={`${issueDeliveries.length}`}>
              {issueDeliveries.slice(0, 20).map((rec) => (
                <List.Item
                  key={`${rec.eventId}-${rec.hookId}`}
                  title={rec.hookName}
                  subtitle={
                    rec.status === "claimed"
                      ? "Interrupted before completion (not auto-retried)"
                      : (rec.error ?? "Delivery failed")
                  }
                  icon={{
                    source: Icon.ExclamationMark,
                    tintColor: rec.status === "claimed" ? Color.Yellow : Color.Red,
                  }}
                  accessories={[{ tag: rec.event }, { text: new Date(rec.at).toLocaleTimeString() }]}
                  actions={
                    <ActionPanel>
                      <Action title="Create Focus Hook" icon={Icon.Plus} onAction={openCreateForm} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
