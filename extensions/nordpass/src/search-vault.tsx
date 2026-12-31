import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { SetupView } from "./components/SetupView";
import { UnlockVaultForm } from "./components/UnlockVaultForm";
import { VaultItemActions } from "./components/VaultItemActions";
import { VaultItemDetailView } from "./components/VaultItemDetail";
import { createNordPassClient, type CreatedClient } from "./lib/create-client";
import { formatItemSubtitle, getItemTypeLabel } from "./lib/formatters";
import { NordPassCliError, type VaultItemDetail, type VaultItemSummary, type VaultItemType } from "./lib/types";

type VaultViewState =
  "loading" | "cli-missing" | "consent-required" | "unauthenticated" | "locked" | "unlocked" | "error";

const DETAIL_FETCH_DEBOUNCE_MS = 200;
const LOCK_POLL_INTERVAL_MS = 15_000;
const AUTO_HIDE_REVEAL_MS = 60_000;

const ITEM_TYPE_FILTERS: { title: string; value: "all" | VaultItemType }[] = [
  { title: "All Types", value: "all" },
  { title: "Passwords", value: "password" },
  { title: "Secure Notes", value: "note" },
  { title: "Credit Cards", value: "card" },
  { title: "Personal Info", value: "identity" },
  { title: "API Credentials", value: "api_credential" },
  { title: "Servers", value: "server" },
  { title: "Databases", value: "database" },
  { title: "SSH Keys", value: "ssh_key" },
  { title: "Passkeys", value: "passkey" },
  { title: "Documents", value: "document" },
];

function getItemIcon(type: VaultItemType): Icon {
  switch (type) {
    case "password":
      return Icon.Key;
    case "note":
      return Icon.Document;
    case "card":
      return Icon.CreditCard;
    case "identity":
      return Icon.Person;
    case "passkey":
      return Icon.Fingerprint;
    case "document":
      return Icon.BlankDocument;
    case "api_credential":
      return Icon.Code;
    case "server":
      return Icon.HardDrive;
    case "database":
      return Icon.Coin;
    case "ssh_key":
      return Icon.Terminal;
    default:
      return Icon.Lock;
  }
}

export default function SearchVaultCommand() {
  const [viewState, setViewState] = useState<VaultViewState>("loading");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [items, setItems] = useState<VaultItemSummary[]>([]);
  const [typeFilter, setTypeFilter] = useState<"all" | VaultItemType>("all");
  const [isShowingDetail, setIsShowingDetail] = useState(false);
  const [revealedItemId, setRevealedItemId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [cacheVersion, setCacheVersion] = useState(0);

  const clientRef = useRef<CreatedClient | null>(null);
  const detailCacheRef = useRef<Map<string, VaultItemDetail>>(new Map());
  const selectedIdRef = useRef<string | null>(null);
  const initAbortRef = useRef<AbortController | null>(null);
  const revealAbortRef = useRef<AbortController | null>(null);

  const cancelReveal = useCallback(() => {
    revealAbortRef.current?.abort();
    revealAbortRef.current = null;
    setRevealedItemId(null);
  }, []);

  const clearCache = useCallback(() => {
    detailCacheRef.current.clear();
    setCacheVersion((v) => v + 1);
  }, []);

  const resetToState = useCallback(
    (nextState: "cli-missing" | "consent-required" | "unauthenticated" | "locked" | "error", message = "") => {
      cancelReveal();
      clearCache();
      setItems([]);
      setLoadingDetailId(null);
      if (nextState === "cli-missing") {
        clientRef.current = null;
      }
      if (nextState === "unauthenticated" || nextState === "cli-missing") {
        setAccountEmail(null);
      }
      setErrorMessage(message);
      setViewState(nextState);
    },
    [cancelReveal, clearCache],
  );

  const cacheDetail = useCallback((detail: VaultItemDetail) => {
    detailCacheRef.current.set(detail.id, detail);
    setCacheVersion((v) => v + 1);
  }, []);

  const loadVaultItems = useCallback(async (created: CreatedClient, signal?: AbortSignal) => {
    const list = await created.client.listItems(undefined, { signal });
    if (signal?.aborted) {
      return;
    }
    setItems(list);
    setViewState("unlocked");
  }, []);

  const initialize = useCallback(async () => {
    initAbortRef.current?.abort();
    const controller = new AbortController();
    initAbortRef.current = controller;

    cancelReveal();
    setViewState("loading");
    setErrorMessage("");

    let created: CreatedClient;
    try {
      created = createNordPassClient();
      clientRef.current = created;
    } catch (error) {
      if (initAbortRef.current === controller) {
        initAbortRef.current = null;
      }
      if (error instanceof NordPassCliError && error.code === "CLI_NOT_FOUND") {
        resetToState("cli-missing");
        return;
      }
      resetToState("error", error instanceof Error ? error.message : String(error));
      return;
    }

    try {
      const status = await created.client.whoami({ signal: controller.signal });
      if (controller.signal.aborted) {
        return;
      }
      setAccountEmail(status.email);
      if (!status.authenticated) {
        resetToState("unauthenticated");
        return;
      }
      if (!status.vaultUnlocked) {
        resetToState("locked");
        return;
      }
      await loadVaultItems(created, controller.signal);
    } catch (error) {
      if (controller.signal.aborted || (error instanceof NordPassCliError && error.code === "ABORTED")) {
        return;
      }
      if (error instanceof NordPassCliError) {
        if (error.code === "CLI_NOT_FOUND") {
          resetToState("cli-missing");
          return;
        }
        if (error.code === "CONSENT_REQUIRED") {
          resetToState("consent-required");
          return;
        }
        if (error.code === "NOT_AUTHENTICATED") {
          resetToState("unauthenticated");
          return;
        }
        if (error.code === "VAULT_LOCKED") {
          resetToState("locked");
          return;
        }
      }
      resetToState("error", error instanceof Error ? error.message : String(error));
    } finally {
      if (initAbortRef.current === controller) {
        initAbortRef.current = null;
      }
    }
  }, [cancelReveal, loadVaultItems, resetToState]);

  useEffect(() => {
    void initialize();
    return () => {
      initAbortRef.current?.abort();
      revealAbortRef.current?.abort();
      detailCacheRef.current.clear();
    };
  }, [initialize]);

  // Always revalidate item details with the CLI when the detail pane is shown for the
  // selected item (debounced and abortable) so locked vaults and rotated TOTP codes are caught.
  useEffect(() => {
    if (!isShowingDetail || !selectedId || viewState !== "unlocked") {
      return;
    }
    const created = clientRef.current;
    if (!created) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (cancelled) {
        return;
      }
      setLoadingDetailId(selectedId);

      void created.client
        .getItem(selectedId, { signal: controller.signal })
        .then((detail) => {
          if (!cancelled) {
            cacheDetail(detail);
          }
        })
        .catch(async (error: unknown) => {
          if (cancelled || (error instanceof NordPassCliError && error.code === "ABORTED")) {
            return;
          }
          if (error instanceof NordPassCliError && error.code === "VAULT_LOCKED") {
            resetToState("locked");
            return;
          }
          if (error instanceof NordPassCliError && error.code === "NOT_AUTHENTICATED") {
            resetToState("unauthenticated");
            return;
          }
          if (error instanceof NordPassCliError && error.code === "CONSENT_REQUIRED") {
            resetToState("consent-required");
            return;
          }
          await showToast({
            style: Toast.Style.Failure,
            title: "Failed to load item details",
            message: error instanceof Error ? error.message : String(error),
          });
        })
        .finally(() => {
          if (!cancelled) {
            setLoadingDetailId((current) => (current === selectedId ? null : current));
          }
        });
    }, DETAIL_FETCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [cacheDetail, isShowingDetail, resetToState, selectedId, viewState]);

  // Poll vault lock state while secrets are revealed so external `np lock` or auto-lock
  // clears the detail pane promptly, and auto-hide revealed secrets after 60s.
  useEffect(() => {
    if (viewState !== "unlocked" || !revealedItemId) {
      return;
    }
    const created = clientRef.current;
    if (!created) {
      return;
    }

    let cancelled = false;
    let pollController: AbortController | null = null;

    const autoHideTimer = setTimeout(() => {
      if (!cancelled) {
        setRevealedItemId(null);
      }
    }, AUTO_HIDE_REVEAL_MS);

    const interval = setInterval(() => {
      pollController?.abort();
      const controller = new AbortController();
      pollController = controller;

      void created.client
        .whoami({ signal: controller.signal })
        .then((status) => {
          if (cancelled || controller.signal.aborted) {
            return;
          }
          if (!status.authenticated) {
            resetToState("unauthenticated");
          } else if (!status.vaultUnlocked) {
            resetToState("locked");
          }
        })
        .catch((error: unknown) => {
          if (cancelled || (error instanceof NordPassCliError && error.code === "ABORTED")) {
            return;
          }
          if (error instanceof NordPassCliError && error.code === "VAULT_LOCKED") {
            resetToState("locked");
          } else if (error instanceof NordPassCliError && error.code === "NOT_AUTHENTICATED") {
            resetToState("unauthenticated");
          }
        });
    }, LOCK_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearTimeout(autoHideTimer);
      clearInterval(interval);
      pollController?.abort();
    };
  }, [resetToState, revealedItemId, viewState]);

  const handleToggleReveal = useCallback(async () => {
    const targetId = selectedIdRef.current;
    if (!targetId) {
      return;
    }
    if (revealedItemId === targetId) {
      cancelReveal();
      return;
    }
    const created = clientRef.current;
    if (!created) {
      return;
    }

    revealAbortRef.current?.abort();
    const controller = new AbortController();
    revealAbortRef.current = controller;

    const toast = await showToast({ style: Toast.Style.Animated, title: "Verifying vault access..." });
    try {
      const fresh = await created.client.getItem(targetId, { signal: controller.signal });
      if (controller.signal.aborted || selectedIdRef.current !== targetId) {
        await toast.hide();
        return;
      }
      cacheDetail(fresh);
      await toast.hide();
      setRevealedItemId(targetId);
    } catch (error) {
      if (controller.signal.aborted || (error instanceof NordPassCliError && error.code === "ABORTED")) {
        await toast.hide();
        return;
      }
      if (error instanceof NordPassCliError && error.code === "VAULT_LOCKED") {
        resetToState("locked");
        toast.style = Toast.Style.Failure;
        toast.title = "Vault is locked";
        return;
      }
      if (error instanceof NordPassCliError && error.code === "NOT_AUTHENTICATED") {
        resetToState("unauthenticated");
        await toast.hide();
        return;
      }
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to verify vault access";
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      if (revealAbortRef.current === controller) {
        revealAbortRef.current = null;
      }
    }
  }, [cacheDetail, cancelReveal, resetToState, revealedItemId]);

  const handleRefresh = useCallback(async () => {
    cancelReveal();
    clearCache();
    await initialize();
  }, [cancelReveal, clearCache, initialize]);

  const handleSync = useCallback(async () => {
    const created = clientRef.current;
    if (!created) {
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Syncing NordPass vault..." });
    try {
      await created.client.sync();
      cancelReveal();
      clearCache();
      await loadVaultItems(created);
      toast.style = Toast.Style.Success;
      toast.title = "Vault synced";
    } catch (error) {
      if (error instanceof NordPassCliError && error.code === "VAULT_LOCKED") {
        resetToState("locked");
        toast.style = Toast.Style.Failure;
        toast.title = "Vault is locked";
        return;
      }
      if (error instanceof NordPassCliError && error.code === "NOT_AUTHENTICATED") {
        resetToState("unauthenticated");
        await toast.hide();
        return;
      }
      if (error instanceof NordPassCliError && error.code === "CONSENT_REQUIRED") {
        resetToState("consent-required");
        await toast.hide();
        return;
      }
      toast.style = Toast.Style.Failure;
      toast.title = "Sync failed";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }, [cancelReveal, clearCache, loadVaultItems, resetToState]);

  const handleLock = useCallback(async () => {
    const created = clientRef.current;
    if (!created) {
      return;
    }
    try {
      await created.client.lock();
      resetToState("locked");
      await showHUD("NordPass vault locked");
    } catch (error) {
      if (error instanceof NordPassCliError && error.code === "VAULT_LOCKED") {
        resetToState("locked");
        await showHUD("NordPass vault is already locked");
        return;
      }
      if (error instanceof NordPassCliError && error.code === "NOT_AUTHENTICATED") {
        resetToState("unauthenticated");
        return;
      }
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to lock vault",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }, [resetToState]);

  const handleVaultLocked = useCallback(() => {
    resetToState("locked");
  }, [resetToState]);

  const handleUnauthenticated = useCallback(() => {
    resetToState("unauthenticated");
  }, [resetToState]);

  if (viewState === "cli-missing" || viewState === "consent-required" || viewState === "unauthenticated") {
    return <SetupView mode={viewState} cliPath={clientRef.current?.cliPath} onRetry={() => void handleRefresh()} />;
  }

  if (viewState === "locked" && clientRef.current) {
    return (
      <UnlockVaultForm
        client={clientRef.current.client}
        cliPath={clientRef.current.cliPath}
        email={accountEmail}
        onUnlocked={() => {
          void handleRefresh();
        }}
        onRefreshStatus={() => {
          void handleRefresh();
        }}
      />
    );
  }

  if (viewState === "error") {
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not connect to NordPass CLI"
          description={errorMessage}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void handleRefresh()}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const primaryAction = clientRef.current?.preferences.primaryAction ?? "paste";
  const filteredItems = typeFilter === "all" ? items : items.filter((item) => item.type === typeFilter);
  // cacheVersion ensures detail panel re-renders immediately after caching
  void cacheVersion;

  return (
    <List
      isLoading={viewState === "loading"}
      isShowingDetail={isShowingDetail}
      searchBarPlaceholder="Search NordPass vault..."
      onSelectionChange={(id) => {
        if (selectedIdRef.current !== id) {
          cancelReveal();
        }
        selectedIdRef.current = id;
        setSelectedId(id);
      }}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by item type"
          value={typeFilter}
          onChange={(value) => setTypeFilter(value as "all" | VaultItemType)}
        >
          {ITEM_TYPE_FILTERS.map((filter) => (
            <List.Dropdown.Item key={filter.value} title={filter.title} value={filter.value} />
          ))}
        </List.Dropdown>
      }
    >
      {viewState === "unlocked" && filteredItems.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={items.length === 0 ? "Your NordPass vault is empty" : "No matching items"}
          description={items.length === 0 ? "Try syncing your vault with ⌘ ⌥ S." : "Try a different filter or query."}
          actions={
            <ActionPanel>
              <Action
                title="Sync Vault"
                icon={Icon.Cloud}
                shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
                onAction={() => void handleSync()}
              />
              <Action
                title="Refresh Vault"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void handleRefresh()}
              />
              <Action
                title="Lock Vault"
                icon={Icon.Lock}
                shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
                onAction={() => void handleLock()}
              />
            </ActionPanel>
          }
        />
      ) : (
        filteredItems.map((item) => {
          const cachedDetail = detailCacheRef.current.get(item.id);
          const subtitle = formatItemSubtitle(item);
          const keywords = [getItemTypeLabel(item.type), item.folder, item.url, item.username].filter(
            (kw): kw is string => Boolean(kw && kw.trim().length > 0),
          );
          const isRevealed = revealedItemId === item.id;

          return (
            <List.Item
              key={item.id}
              id={item.id}
              icon={getItemIcon(item.type)}
              title={item.title}
              subtitle={isShowingDetail ? undefined : subtitle}
              keywords={keywords}
              accessories={
                !isShowingDetail && item.folder
                  ? [{ tag: item.folder }]
                  : !isShowingDetail
                    ? [{ text: getItemTypeLabel(item.type) }]
                    : undefined
              }
              detail={
                <VaultItemDetailView
                  item={cachedDetail}
                  isLoading={loadingDetailId === item.id}
                  revealSecrets={isRevealed}
                />
              }
              actions={
                clientRef.current ? (
                  <VaultItemActions
                    item={item}
                    cachedDetail={cachedDetail}
                    client={clientRef.current.client}
                    primaryAction={primaryAction}
                    isShowingDetail={isShowingDetail}
                    revealSecrets={isRevealed}
                    onCacheDetail={cacheDetail}
                    onToggleDetail={() => setIsShowingDetail((prev) => !prev)}
                    onToggleReveal={() => void handleToggleReveal()}
                    onSync={() => void handleSync()}
                    onLock={() => void handleLock()}
                    onRefresh={() => void handleRefresh()}
                    onVaultLocked={handleVaultLocked}
                    onUnauthenticated={handleUnauthenticated}
                  />
                ) : undefined
              }
            />
          );
        })
      )}
    </List>
  );
}
