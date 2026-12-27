import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ErrorView, showError } from "./components/errors";
import { VaultForm } from "./components/vault-form";
import { relic } from "./lib/client";
import { openInTerminal } from "./lib/terminal";
import { expiryNotice, fieldLabel, KIND_LABELS, kindLabel, type VaultItem } from "./lib/vault";

const KIND_ICONS: Record<string, Icon> = {
  api: Icon.Key,
  login: Icon.Person,
  database: Icon.Coin,
  ssh: Icon.Terminal,
  certificate: Icon.Document,
  file: Icon.BlankDocument,
  note: Icon.Pencil,
  secret: Icon.Lock,
};

function VaultFields({ item }: { item: VaultItem }) {
  const { data, error, isLoading, revalidate } = usePromise(
    (id: string) => relic.vaultFields(id),
    [item.id],
    { onError: () => {} },
  );
  return (
    <List isLoading={isLoading} navigationTitle={item.name} searchBarPlaceholder="Search fields">
      {error && !isLoading ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : (
        data?.map((field) => (
          <List.Item
            key={field}
            title={fieldLabel(field)}
            actions={
              <ActionPanel>
                <Action
                  title="Reveal in Terminal"
                  icon={Icon.Terminal}
                  onAction={() =>
                    openInTerminal(["vault", "reveal", item.id, field]).catch(showError)
                  }
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

export default function SearchVault() {
  // Not cached: the vault encrypts item names, so they stay in memory.
  const { data, error, isLoading, revalidate } = usePromise(() => relic.vaultItems(), [], {
    onError: () => {},
  });

  const generalActions = (
    <>
      <Action.Push
        title="Add Item"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<VaultForm onSaved={revalidate} />}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </>
  );

  async function remove(item: VaultItem) {
    const confirmed = await confirmAlert({
      title: `Delete ${item.name}?`,
      message: item.linkCount
        ? "This also removes its links to projects. You can't undo it."
        : "You can't undo this.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await showToast({ style: Toast.Style.Animated, title: `Deleting ${item.name}` });
    await relic.deleteVaultItem(item.id);
    revalidate();
    await showToast({ style: Toast.Style.Success, title: `Deleted ${item.name}` });
  }

  function vaultItem(item: VaultItem) {
    const notice = expiryNotice(item);
    return (
      <List.Item
        key={item.id}
        icon={KIND_ICONS[item.kind] ?? Icon.Lock}
        title={item.name}
        subtitle={kindLabel(item.kind)}
        keywords={[KIND_LABELS[item.kind] ?? item.kind]}
        accessories={
          notice
            ? [{ tag: { value: notice.text, color: notice.urgent ? Color.Red : Color.Orange } }]
            : []
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action.Push
                title="Show Fields"
                icon={Icon.List}
                target={<VaultFields item={item} />}
              />
              <Action.CopyToClipboard
                title="Copy Item ID"
                content={item.id}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </ActionPanel.Section>
            <ActionPanel.Section>
              {generalActions}
              <Action
                title="Delete Item"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => remove(item).catch(showError)}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search vault by name or kind">
      {error && !isLoading ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : (
        <>
          {!isLoading && (
            <List.EmptyView
              icon={Icon.Lock}
              title="No Vault Items"
              actions={<ActionPanel>{generalActions}</ActionPanel>}
            />
          )}
          {data?.map(vaultItem)}
        </>
      )}
    </List>
  );
}
