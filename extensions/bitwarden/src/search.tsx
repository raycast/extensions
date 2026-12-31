import { useMemo } from "react";
import { List, Icon, ActionPanel } from "@raycast/api";
import RootErrorBoundary from "~/components/RootErrorBoundary";
import VaultItem from "~/components/searchVault/Item";
import ListFolderDropdown from "~/components/ListFolderDropdown";
import { BitwardenProvider } from "~/context/bitwarden";
import { FavoritesProvider, useSeparateFavoriteItems } from "~/context/favorites";
import { SessionProvider } from "~/context/session";
import { useVaultContext, VaultProvider } from "~/context/vault";
import { Folder, Item } from "~/types/vault";
import { VaultLoadingFallback } from "~/components/searchVault/VaultLoadingFallback";
import { useVaultSearch } from "./utils/search";
import { VaultActionsSection } from "~/components/actions";

const SearchVaultCommand = () => (
  <RootErrorBoundary>
    <BitwardenProvider loadingFallback={<VaultLoadingFallback />}>
      <SessionProvider unlock>
        <VaultProvider>
          <FavoritesProvider>
            <SearchVaultComponent />
          </FavoritesProvider>
        </VaultProvider>
      </SessionProvider>
    </BitwardenProvider>
  </RootErrorBoundary>
);

function SearchVaultComponent() {
  const { items, folders, currentFolderId, isLoading, isEmpty } = useVaultContext();
  const { setSearchText, filteredItems, limit, pagination } = useVaultSearch(items, currentFolderId);
  const groups = useSeparateFavoriteItems(filteredItems);
  const favoriteItems = groups.favoriteItems.slice(0, limit);
  const nonFavoriteItems = groups.nonFavoriteItems.slice(0, Math.max(0, limit - favoriteItems.length));
  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);

  return (
    <List
      searchBarPlaceholder="Search vault"
      pagination={pagination}
      filtering={false}
      isLoading={isLoading}
      searchBarAccessory={<ListFolderDropdown />}
      onSearchTextChange={setSearchText}
    >
      {favoriteItems.length > 0 ? (
        <>
          <List.Section title="Favorites">
            <VaultItemList items={favoriteItems} folders={folderMap} />
          </List.Section>
          <List.Section title="Other Items">
            <VaultItemList items={nonFavoriteItems} folders={folderMap} />
          </List.Section>
        </>
      ) : (
        <VaultItemList items={nonFavoriteItems} folders={folderMap} />
      )}
      {isLoading ? (
        <List.EmptyView icon={Icon.ArrowClockwise} title="Loading..." description="Please wait." />
      ) : (
        <List.EmptyView
          icon={{ source: "bitwarden-64.png" }}
          title={isEmpty ? "Vault empty." : "No matching items found."}
          description={
            isEmpty
              ? "Hit the sync button to sync your vault or try logging in again."
              : "Hit the sync button to sync your vault."
          }
          actions={
            !isLoading && (
              <ActionPanel>
                <VaultActionsSection />
              </ActionPanel>
            )
          }
        />
      )}
    </List>
  );
}

function VaultItemList({ items, folders }: { items: Item[]; folders: Map<string, Folder> }) {
  return (
    <>
      {items.map((item) => (
        <VaultItem key={item.id} item={item} folder={item.folderId ? folders.get(item.folderId) : undefined} />
      ))}
    </>
  );
}

export default SearchVaultCommand;
