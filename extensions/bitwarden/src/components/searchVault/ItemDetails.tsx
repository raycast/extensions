import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import ItemFieldList from "~/components/searchVault/ItemFieldList";
import { useVaultContext } from "~/context/vault";
import { Item } from "~/types/vault";
import { captureException } from "~/utils/development";
import { FailedToLoadVaultItemsError, getDisplayableErrorMessage } from "~/utils/errors";
import VaultItemContext from "./context/vaultItem";
import { resolvePendingField } from "./utils/buildFieldSections";
import type { ItemField } from "./types/item-field";

function ItemDetails({ selectedItem }: { selectedItem: Item }) {
  const { folders, itemLoader } = useVaultContext();
  const [item, setItem] = useState(selectedItem);
  const [error, setError] = useState<string>();
  const [attempt, retry] = useState(0);
  const active = useRef(false);
  const pending = itemLoader.isCached(item);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    if (!pending) return;
    let cancelled = false;
    void itemLoader.resolve(item).then(
      (live) => {
        if (!cancelled) setItem(live);
      },
      (err) => {
        if (cancelled) return;
        captureException("Failed to load item details", err);
        setError(
          err instanceof FailedToLoadVaultItemsError
            ? err.message
            : getDisplayableErrorMessage(err) || "Please try again."
        );
      }
    );
    return () => {
      cancelled = true;
    };
  }, [itemLoader, item, pending, attempt]);

  if (error) {
    return (
      <List navigationTitle={selectedItem.name}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to load item"
          description={error}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={() => {
                  setError(undefined);
                  retry((n) => n + 1);
                }}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  async function getField(field: ItemField) {
    const live = await itemLoader.resolve(item);
    if (!active.current) return;
    return resolvePendingField(item, live, field);
  }

  const folderName = folders.find((f) => f.id === item.folderId)?.name;
  return (
    <VaultItemContext.Provider value={item}>
      <ItemFieldList item={item} folderName={folderName} pendingField={pending ? getField : undefined} />
    </VaultItemContext.Provider>
  );
}

export default ItemDetails;
