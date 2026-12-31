import { getPreferenceValues, showToast, Toast } from "@raycast/api";
import { createContext, ReactNode, useContext, useMemo, useReducer, useState } from "react";
import { createItemLoader } from "~/components/searchVault/utils/itemLoader";
import { useBitwarden } from "~/context/bitwarden";
import { useSession } from "~/context/session";
import { Folder, Item, Vault } from "~/types/vault";
import { captureException } from "~/utils/development";
import useVaultCaching from "~/components/searchVault/utils/useVaultCaching";
import { getDisplayableErrorMessage } from "~/utils/errors";
import useOnceEffect from "~/utils/hooks/useOnceEffect";
import { useCachedState } from "@raycast/utils";
import { CACHE_KEYS, FOLDER_OPTIONS } from "~/constants/general";

export type VaultState = Vault & {
  isLoading: boolean;
};

export type VaultContextType = VaultState & {
  itemLoader: ReturnType<typeof createItemLoader>;
  isEmpty: boolean;
  syncItems: () => Promise<void>;
  loadItems: (options?: { suppressErrorToast?: boolean }) => Promise<void>;
  currentFolderId: Nullable<string>;
  setCurrentFolder: (folderOrId: Nullable<string | Folder>) => void;
  updateState: (next: React.SetStateAction<VaultState>) => void;
};

export const VaultContext = createContext<VaultContextType | null>(null);

function getInitialState(): VaultState {
  return { items: [], folders: [], isLoading: true };
}

export type VaultProviderProps = {
  children: ReactNode;
};

const { syncOnLaunch } = getPreferenceValues<AllPreferences>();

export function VaultProvider(props: VaultProviderProps) {
  const { children } = props;

  const session = useSession();
  const bitwarden = useBitwarden();
  const { getCachedVault, cacheVault } = useVaultCaching();

  const [currentFolderId, setCurrentFolderId] = useCachedState<Nullable<string>>(CACHE_KEYS.CURRENT_FOLDER_ID, null);
  const [state, setState] = useReducer(
    (previous: VaultState, next: Partial<VaultState>) => ({ ...previous, ...next }),
    getCachedVault,
    (readCache) => ({ ...getInitialState(), ...readCache() })
  );

  const [itemLoader] = useState(() => createItemLoader(bitwarden, state.items));

  useOnceEffect(() => {
    if (syncOnLaunch) {
      void syncItems({ isInitial: true });
    } else {
      void loadItems();
    }
  }, session.active && session.token);

  async function loadItems(options?: { suppressErrorToast?: boolean }) {
    try {
      setState({ isLoading: true });

      // Make fresh entries available immediately, even if folders are still loading.
      const [items, { result: folders, error }] = await Promise.all([
        itemLoader.loadAll().then((items) => {
          items.sort(favoriteItemsFirstSorter);
          setState({ items });
          return items;
        }),
        bitwarden.listFolders(),
      ]);
      if (error) throw error;
      setState({ folders });
      cacheVault(items, folders);
    } catch (error) {
      if (!options?.suppressErrorToast) {
        await showToast(Toast.Style.Failure, "Failed to load vault items", getDisplayableErrorMessage(error));
      }
      captureException("Failed to load vault items", error);
    } finally {
      setState({ isLoading: false });
    }
  }

  async function syncItems(props?: { isInitial?: boolean }) {
    const { isInitial = false } = props ?? {};

    const toast = await showToast({
      title: "Syncing vault...",
      message: isInitial ? "Background task" : undefined,
      style: Toast.Style.Animated,
    });
    try {
      const { error } = await bitwarden.sync();
      if (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to sync vault";
        toast.message = getDisplayableErrorMessage(error);
      }
      await loadItems({ suppressErrorToast: !!error });
      if (!error) await toast.hide();
    } catch (error) {
      await bitwarden.logout();
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to sync vault";
      toast.message = getDisplayableErrorMessage(error);
    }
  }

  function setCurrentFolder(folderOrId: Nullable<string | Folder>) {
    setCurrentFolderId(typeof folderOrId === "string" ? folderOrId : folderOrId?.id);
  }

  function updateState(next: React.SetStateAction<VaultState>) {
    const newState = typeof next === "function" ? next(state) : next;
    setState(newState);
    cacheVault(newState.items, newState.folders);
  }

  const visibleItems = useMemo(
    () => filterItemsByFolderId(state.items, currentFolderId),
    [state.items, currentFolderId]
  );
  const memoizedValue: VaultContextType = useMemo(
    () => ({
      ...state,
      itemLoader,
      items: visibleItems,
      isEmpty: state.items.length == 0,
      isLoading: state.isLoading || session.isLoading,
      currentFolderId,
      syncItems,
      loadItems,
      setCurrentFolder,
      updateState,
    }),
    [
      state,
      itemLoader,
      visibleItems,
      session.isLoading,
      currentFolderId,
      syncItems,
      loadItems,
      setCurrentFolder,
      updateState,
    ]
  );

  return <VaultContext.Provider value={memoizedValue}>{children}</VaultContext.Provider>;
}

function filterItemsByFolderId(items: Item[], folderId: Nullable<string>) {
  if (!folderId || folderId === FOLDER_OPTIONS.ALL) return items;
  if (folderId === FOLDER_OPTIONS.NO_FOLDER) return items.filter((item) => item.folderId === null);
  return items.filter((item) => item.folderId === folderId);
}

function favoriteItemsFirstSorter(a: Item, b: Item) {
  if (a.favorite && b.favorite) return 0;
  return a.favorite ? -1 : 1;
}

export const useVaultContext = () => {
  const context = useContext(VaultContext);
  if (context == null) {
    throw new Error("useVault must be used within a VaultProvider");
  }

  return context;
};
