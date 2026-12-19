import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import {
  AliasStoreData,
  getAliasStore,
  getNetworkDisplayInfo,
  removeAlias,
  setAlias,
  validateAlias,
} from "./lib/aliases";
import {
  KnownNetworkItem,
  NearbyNetwork,
  NetworkRowKind,
  RowActionId,
  WifiState,
  connectToNetwork,
  disconnectCurrentNetwork,
  forgetKnownNetwork,
  formatSignalLabel,
  getNetworkRowActionSpec,
  getWifiSnapshot,
  invalidateInFlightScan,
  isScanInFlight,
  mergeCachedStageSnapshot,
  openLocationSettings,
  openWifiSettings,
  setWifiPower,
} from "./lib/wifi";

const DEFAULT_REFRESH_SECONDS = 10;
const MIN_REFRESH_SECONDS = 3;
const AUTO_REJOIN_CHECK_DELAYS_MS = [2500, 5500, 9000] as const;

function parseRefreshIntervalMs(rawValue: string | undefined): number {
  const parsed = Number.parseInt(rawValue ?? "", 10);
  const seconds = Number.isFinite(parsed) && parsed >= MIN_REFRESH_SECONDS ? parsed : DEFAULT_REFRESH_SECONDS;
  return seconds * 1000;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim();
  }
  return String(error);
}

function formatUpdatedSubtitle(lastUpdatedAt: number, nowMs: number): string {
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - lastUpdatedAt) / 1000));
  return `Updated ${elapsedSeconds}s ago · ⌘R to Refresh`;
}

function getSecurityAccessory(isSecured: boolean | null, security: string | null): List.Item.Accessory | null {
  if (isSecured === null) {
    return null;
  }
  if (isSecured) {
    return { icon: Icon.Lock, tooltip: security ?? "Secured" };
  }
  return { icon: Icon.LockUnlocked, tooltip: "Open network" };
}

function getKnownInRangeAccessories(item: KnownNetworkItem): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  const securityAccessory = getSecurityAccessory(item.isSecured, item.security);
  if (securityAccessory) {
    accessories.push(securityAccessory);
  }
  if (item.rssi !== null) {
    accessories.push({ text: formatSignalLabel(item.rssi) });
  }
  if (item.status === "connected") {
    accessories.push({ tag: { value: "Connected", color: Color.Green } });
  }
  return accessories;
}

function getAvailableNetworkAccessories(network: NearbyNetwork): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  const securityAccessory = getSecurityAccessory(network.isSecured, network.security);
  if (securityAccessory) {
    accessories.push(securityAccessory);
  }
  accessories.push({ text: formatSignalLabel(network.rssi) });
  return accessories;
}

interface InitialWifiBundle {
  readonly snapshot: WifiState;
  readonly aliasStore: AliasStoreData;
}

const EMPTY_ALIAS_STORE: AliasStoreData = {
  aliases: {},
  hiddenOriginals: {},
};

async function loadInitialWifiBundle(): Promise<InitialWifiBundle> {
  const [snapshot, aliasStore] = await Promise.all([getWifiSnapshot("cached"), getAliasStore()]);
  return { snapshot, aliasStore };
}

function RenameNetworkForm(props: {
  readonly realSsid: string;
  readonly currentAlias?: string;
  readonly onSave: (realSsid: string, rawAlias: string) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ alias: string }>({
    initialValues: {
      alias: props.currentAlias ?? props.realSsid,
    },
    validation: {
      alias: (value) => validateAlias(value ?? "", props.realSsid),
    },
    onSubmit: async (values) => {
      try {
        await props.onSave(props.realSsid, values.alias);
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Failed to Save Network Name" });
      }
    },
  });

  return (
    <Form
      navigationTitle={props.currentAlias ? "Edit Nickname" : "Set Nickname"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Nickname" icon={Icon.Checkmark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Nickname"
        placeholder={props.realSsid}
        info="Local display nickname only. The original network name stays hidden until you reset it."
        {...itemProps.alias}
      />
    </Form>
  );
}

export default function ManageWifiNetworksCommand() {
  const preferences = getPreferenceValues<Preferences.ManageWifiNetworks>();
  const refreshIntervalMs = useMemo(
    () => parseRefreshIntervalMs(preferences.refreshInterval),
    [preferences.refreshInterval],
  );

  const [displaySnapshot, setDisplaySnapshot] = useState<WifiState | undefined>(undefined);
  const [aliasStoreOverride, setAliasStoreOverride] = useState<AliasStoreData | undefined>(undefined);
  const [availableNetworks, setAvailableNetworks] = useState<readonly NearbyNetwork[]>([]);
  const [isScanningFull, setIsScanningFull] = useState(false);
  const [isPollingOther, setIsPollingOther] = useState(false);
  const [isActing, setIsActing] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(undefined);
  const [lastKnownUpdatedAt, setLastKnownUpdatedAt] = useState<number>(() => Date.now());
  const [lastAvailableUpdatedAt, setLastAvailableUpdatedAt] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const isMountedRef = useRef(true);
  const activeScanOwnerRef = useRef<symbol | null>(null);
  const activeActionOwnerRef = useRef<symbol | null>(null);
  const isActingRef = useRef(false);
  const isCachedLoadingRef = useRef(false);
  const actionEpochRef = useRef(0);
  const snapshotRevisionRef = useRef(0);
  const autoRejoinTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const activeSnapshotRef = useRef<WifiState | undefined>(undefined);
  const activeAliasStoreRef = useRef<AliasStoreData>(EMPTY_ALIAS_STORE);

  const startScanLock = useCallback((): symbol => {
    const token = Symbol("scan");
    activeScanOwnerRef.current = token;
    return token;
  }, []);

  const releaseScanLock = useCallback((token: symbol): boolean => {
    if (activeScanOwnerRef.current === token) {
      activeScanOwnerRef.current = null;
      return true;
    }
    return false;
  }, []);

  const clearAutoRejoinTimers = useCallback(() => {
    for (const timer of autoRejoinTimersRef.current) {
      clearTimeout(timer);
    }
    autoRejoinTimersRef.current = [];
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearAutoRejoinTimers();
    };
  }, [clearAutoRejoinTimers]);

  // 1s clock tick purely for the "Updated Xs ago · ⌘R to Refresh" subtitle.
  useEffect(() => {
    const timer = setInterval(() => {
      if (isMountedRef.current) {
        setNowMs(Date.now());
      }
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, []);

  const applySnapshotToUi = useCallback((nextSnapshot: WifiState) => {
    setAvailableNetworks(nextSnapshot.availableNetworks);
    setLastKnownUpdatedAt(nextSnapshot.fetchedAt);
    setLastAvailableUpdatedAt(nextSnapshot.fetchedAt);
    setNowMs(Date.now());
  }, []);

  const expectedCacheEpochRef = useRef(actionEpochRef.current);
  const pendingFallbackFullScanEpochRef = useRef<number | null>(null);
  const runFullScanStageRef = useRef<
    ((options?: { readonly showRefreshedToast?: boolean; readonly fresh?: boolean }) => Promise<void>) | null
  >(null);
  const {
    data: cachedBundle,
    error: cachedError,
    isLoading: isCachedLoading,
    revalidate: revalidateCached,
    mutate,
  } = useCachedPromise(loadInitialWifiBundle, [], {
    keepPreviousData: true,
    onData: (bundle) => {
      if (!isMountedRef.current || actionEpochRef.current !== expectedCacheEpochRef.current) {
        return;
      }
      const merged = mergeCachedStageSnapshot(activeSnapshotRef.current, bundle.snapshot);
      setDisplaySnapshot(merged);
      setAliasStoreOverride((prev) => prev ?? bundle.aliasStore);
      applySnapshotToUi(merged);

      if (pendingFallbackFullScanEpochRef.current === actionEpochRef.current) {
        pendingFallbackFullScanEpochRef.current = null;
        if (merged.isPowerOn) {
          void runFullScanStageRef.current?.({ fresh: true });
        }
      }
    },
    failureToastOptions: {
      title: "Failed to Load Wi-Fi Networks",
    },
  });

  const activeSnapshot = displaySnapshot ?? cachedBundle?.snapshot;
  const activeAliasStore = aliasStoreOverride ?? cachedBundle?.aliasStore ?? EMPTY_ALIAS_STORE;
  const activeAliases = activeAliasStore.aliases;
  activeSnapshotRef.current = activeSnapshot;
  activeAliasStoreRef.current = activeAliasStore;

  const updateCachedBundle = useCallback(
    async (nextSnapshot: WifiState, nextAliasStore: AliasStoreData) => {
      const nextBundle: InitialWifiBundle = { snapshot: nextSnapshot, aliasStore: nextAliasStore };
      await mutate(Promise.resolve(nextBundle), {
        optimisticUpdate: () => nextBundle,
        shouldRevalidateAfter: false,
      });
    },
    [mutate],
  );

  useEffect(() => {
    isCachedLoadingRef.current = isCachedLoading;
  }, [isCachedLoading]);

  useEffect(() => {
    isActingRef.current = isActing;
  }, [isActing]);

  const runFullScanStage = useCallback(
    async (options?: { readonly showRefreshedToast?: boolean; readonly fresh?: boolean }) => {
      if (!isMountedRef.current) {
        return;
      }
      const scanEpoch = actionEpochRef.current;
      const scanRevision = snapshotRevisionRef.current;
      const scanToken = startScanLock();
      setIsPollingOther(false);
      setIsScanningFull(true);
      const toast = options?.showRefreshedToast
        ? await showToast({ style: Toast.Style.Animated, title: "Refreshing Wi-Fi Networks…" })
        : undefined;

      try {
        const fullSnapshot = await getWifiSnapshot("full", undefined, { fresh: options?.fresh });
        if (
          !isMountedRef.current ||
          actionEpochRef.current !== scanEpoch ||
          snapshotRevisionRef.current !== scanRevision
        ) {
          if (toast) {
            await toast.hide();
          }
          return;
        }
        setDisplaySnapshot(fullSnapshot);
        applySnapshotToUi(fullSnapshot);
        await updateCachedBundle(fullSnapshot, activeAliasStoreRef.current);
        if (toast) {
          toast.style = Toast.Style.Success;
          toast.title = "Refreshed";
        }
      } catch (error) {
        if (
          !isMountedRef.current ||
          actionEpochRef.current !== scanEpoch ||
          snapshotRevisionRef.current !== scanRevision
        ) {
          if (toast) {
            await toast.hide();
          }
          return;
        }
        if (toast) {
          toast.style = Toast.Style.Failure;
          toast.title = "Failed to Refresh Networks";
          toast.message = getErrorMessage(error);
        }
      } finally {
        if (releaseScanLock(scanToken) && isMountedRef.current) {
          setIsScanningFull(false);
        }
      }
    },
    [applySnapshotToUi, releaseScanLock, startScanLock, updateCachedBundle],
  );

  // Trigger Stage 3 (background full scan) once initial Stage 2 (cachedScanResults) finishes.
  const hasTriggeredInitialFullScanRef = useRef(false);
  useEffect(() => {
    if (!activeSnapshot || isCachedLoading || hasTriggeredInitialFullScanRef.current) {
      return;
    }
    hasTriggeredInitialFullScanRef.current = true;
    if (activeSnapshot.isPowerOn) {
      void runFullScanStage();
    }
  }, [activeSnapshot, isCachedLoading, runFullScanStage]);

  // Poll ONLY the Available Networks section on the configured interval, never overlapping scans.
  useEffect(() => {
    if (!activeSnapshot || !activeSnapshot.isPowerOn || activeSnapshot.isRedacted) {
      return;
    }

    const intervalId = setInterval(() => {
      if (
        activeScanOwnerRef.current !== null ||
        isCachedLoadingRef.current ||
        isActingRef.current ||
        isScanInFlight()
      ) {
        return;
      }
      const pollEpoch = actionEpochRef.current;
      const pollToken = startScanLock();
      setIsPollingOther(true);

      void getWifiSnapshot("full")
        .then(async (nextSnapshot) => {
          if (!isMountedRef.current || actionEpochRef.current !== pollEpoch) {
            return;
          }
          const sameKnownList =
            activeSnapshot.knownSsids.length === nextSnapshot.knownSsids.length &&
            activeSnapshot.knownSsids.every((ssid, idx) => ssid === nextSnapshot.knownSsids[idx]);
          const linkOrProfilesChanged =
            !sameKnownList ||
            nextSnapshot.isPowerOn !== activeSnapshot.isPowerOn ||
            nextSnapshot.isAssociated !== activeSnapshot.isAssociated ||
            nextSnapshot.currentSsid !== activeSnapshot.currentSsid ||
            nextSnapshot.isRedacted !== activeSnapshot.isRedacted;

          if (linkOrProfilesChanged) {
            snapshotRevisionRef.current += 1;
            setDisplaySnapshot(nextSnapshot);
            applySnapshotToUi(nextSnapshot);
            await updateCachedBundle(nextSnapshot, activeAliasStoreRef.current);
          } else {
            setAvailableNetworks(nextSnapshot.availableNetworks);
            const ts = Date.now();
            setLastAvailableUpdatedAt(ts);
            setNowMs(ts);
          }
        })
        .catch(() => {
          // Keep existing Available Networks during transient background scan errors.
        })
        .finally(() => {
          if (releaseScanLock(pollToken) && isMountedRef.current) {
            setIsPollingOther(false);
          }
        });
    }, refreshIntervalMs);

    return () => {
      clearInterval(intervalId);
    };
  }, [activeSnapshot, applySnapshotToUi, refreshIntervalMs, releaseScanLock, startScanLock, updateCachedBundle]);

  // Clear controlled selection only if the selected item disappears from all sections.
  useEffect(() => {
    if (!selectedItemId || !activeSnapshot) {
      return;
    }
    const validIds = new Set<string>();
    if (activeSnapshot.hasHiddenConnectedNetwork) {
      validIds.add("synthetic:__connected_hidden__");
    }
    if (activeSnapshot.isRedacted) {
      validIds.add("synthetic:__redacted_scan__");
    }
    for (const item of activeSnapshot.availableKnownNetworks) {
      validIds.add(`known:${item.ssid}`);
    }
    for (const net of availableNetworks) {
      validIds.add(`other:${net.ssid}`);
    }
    for (const item of activeSnapshot.outOfRangeKnownNetworks) {
      validIds.add(`out:${item.ssid}`);
    }
    if (!validIds.has(selectedItemId)) {
      setSelectedItemId(undefined);
    }
  }, [selectedItemId, activeSnapshot, availableNetworks]);

  const handleManualRefresh = useCallback(async () => {
    if (isActingRef.current) {
      return;
    }
    await runFullScanStage({ showRefreshedToast: true });
  }, [runFullScanStage]);

  runFullScanStageRef.current = runFullScanStage;

  const refreshImmediatelyAfterMutation = useCallback(
    async (mutationEpoch: number) => {
      try {
        const quickSnapshot = await getWifiSnapshot("cached");
        if (!isMountedRef.current || actionEpochRef.current !== mutationEpoch) {
          return;
        }
        setDisplaySnapshot(quickSnapshot);
        applySnapshotToUi(quickSnapshot);
        await updateCachedBundle(quickSnapshot, activeAliasStoreRef.current);
        if (quickSnapshot.isPowerOn) {
          void runFullScanStage({ fresh: true });
        }
      } catch {
        expectedCacheEpochRef.current = mutationEpoch;
        pendingFallbackFullScanEpochRef.current = mutationEpoch;
        revalidateCached();
      }
    },
    [applySnapshotToUi, revalidateCached, runFullScanStage, updateCachedBundle],
  );

  const scheduleAutoRejoinWatch = useCallback(
    (disconnectEpoch: number) => {
      clearAutoRejoinTimers();
      let handled = false;

      for (const delayMs of AUTO_REJOIN_CHECK_DELAYS_MS) {
        const timer = setTimeout(() => {
          if (handled || !isMountedRef.current || actionEpochRef.current !== disconnectEpoch) {
            return;
          }
          void getWifiSnapshot("cached")
            .then(async (checkSnapshot) => {
              if (handled || !isMountedRef.current || actionEpochRef.current !== disconnectEpoch) {
                return;
              }
              if (checkSnapshot.isAssociated) {
                handled = true;
                snapshotRevisionRef.current += 1;
                clearAutoRejoinTimers();
                const merged = mergeCachedStageSnapshot(activeSnapshotRef.current, checkSnapshot);
                setDisplaySnapshot(merged);
                applySnapshotToUi(merged);
                await updateCachedBundle(merged, activeAliasStoreRef.current);
                if (!merged.hasScanResults && merged.isPowerOn) {
                  void runFullScanStageRef.current?.({ fresh: true });
                }
                await showToast({
                  style: Toast.Style.Success,
                  title: "Wi-Fi Reconnected",
                  message: merged.currentSsid ? `Connected to "${merged.currentSsid}".` : "Wi-Fi is connected again.",
                });
              }
            })
            .catch(() => {
              // Ignore transient check errors while watching for auto-rejoin.
            });
        }, delayMs);

        autoRejoinTimersRef.current.push(timer);
      }
    },
    [applySnapshotToUi, clearAutoRejoinTimers, updateCachedBundle],
  );

  const runAction = useCallback(
    async (options: {
      readonly pendingTitle: string;
      readonly successTitle: string;
      readonly failureTitle: string;
      readonly task: () => Promise<void>;
      readonly onSuccess?: (epoch: number) => void;
    }) => {
      if (isActingRef.current) {
        return;
      }
      const actionToken = Symbol("action");
      activeActionOwnerRef.current = actionToken;
      isActingRef.current = true;
      setIsActing(true);

      clearAutoRejoinTimers();
      actionEpochRef.current += 1;
      const currentEpoch = actionEpochRef.current;
      activeScanOwnerRef.current = null;
      setIsScanningFull(false);
      setIsPollingOther(false);
      invalidateInFlightScan();

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: options.pendingTitle,
      });
      try {
        await options.task();
        toast.style = Toast.Style.Success;
        toast.title = options.successTitle;
        await refreshImmediatelyAfterMutation(currentEpoch);
        options.onSuccess?.(currentEpoch);
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = options.failureTitle;
        toast.message = getErrorMessage(error);
      } finally {
        if (activeActionOwnerRef.current === actionToken) {
          activeActionOwnerRef.current = null;
          isActingRef.current = false;
          if (isMountedRef.current) {
            setIsActing(false);
          }
        }
      }
    },
    [clearAutoRejoinTimers, refreshImmediatelyAfterMutation],
  );

  const handleConnectKnown = useCallback(
    async (ssid: string) => {
      if (!activeSnapshot) return;
      const iface = activeSnapshot.interfaceName;
      await runAction({
        pendingTitle: `Connecting to ${ssid}…`,
        successTitle: `Connected to ${ssid}`,
        failureTitle: `Failed to Connect to ${ssid}`,
        task: () => connectToNetwork(iface, ssid),
      });
    },
    [activeSnapshot, runAction],
  );

  const handleConnectOther = useCallback(
    async (network: NearbyNetwork) => {
      if (!activeSnapshot) return;
      const iface = activeSnapshot.interfaceName;
      if (!network.isSecured) {
        await runAction({
          pendingTitle: `Connecting to ${network.ssid}…`,
          successTitle: `Connected to ${network.ssid}`,
          failureTitle: `Failed to Connect to ${network.ssid}`,
          task: () => connectToNetwork(iface, network.ssid),
        });
        return;
      }

      try {
        await openWifiSettings();
        await showToast({
          style: Toast.Style.Success,
          title: "Opened Wi-Fi Settings",
          message: `Select "${network.ssid}" in Wi-Fi Settings to enter its password natively.`,
        });
      } catch (error) {
        await showFailureToast(error, { title: "Failed to Open Wi-Fi Settings" });
      }
    },
    [activeSnapshot, runAction],
  );

  const handleDisconnect = useCallback(
    async (label?: string) => {
      const target = label ? ` from ${label}` : "";
      await runAction({
        pendingTitle: `Disconnecting${target}…`,
        successTitle: `Disconnected${target}`,
        failureTitle: `Failed to Disconnect${target}`,
        task: () => disconnectCurrentNetwork(),
        onSuccess: (epoch) => scheduleAutoRejoinWatch(epoch),
      });
    },
    [runAction, scheduleAutoRejoinWatch],
  );

  const handleForget = useCallback(
    async (ssid: string) => {
      if (!activeSnapshot) return;
      const iface = activeSnapshot.interfaceName;
      const confirmed = await confirmAlert({
        title: `Forget "${ssid}"?`,
        message: "This removes the saved network from your preferred Wi-Fi list and requires administrator approval.",
        icon: Icon.Trash,
        primaryAction: {
          title: "Forget Network",
          style: Alert.ActionStyle.Destructive,
        },
      });
      if (!confirmed) {
        return;
      }

      await runAction({
        pendingTitle: `Forgetting ${ssid}…`,
        successTitle: `Forgot ${ssid}`,
        failureTitle: `Failed to Forget ${ssid}`,
        task: () => forgetKnownNetwork(iface, ssid),
      });
    },
    [activeSnapshot, runAction],
  );

  const handleTogglePower = useCallback(
    async (nextEnabled: boolean) => {
      if (!activeSnapshot) return;
      const iface = activeSnapshot.interfaceName;
      await runAction({
        pendingTitle: nextEnabled ? "Turning Wi-Fi On…" : "Turning Wi-Fi Off…",
        successTitle: nextEnabled ? "Wi-Fi Turned On" : "Wi-Fi Turned Off",
        failureTitle: nextEnabled ? "Failed to Turn Wi-Fi On" : "Failed to Turn Wi-Fi Off",
        task: () => setWifiPower(iface, nextEnabled),
      });
    },
    [activeSnapshot, runAction],
  );

  const handleJoinOtherNetwork = useCallback(async () => {
    try {
      await openWifiSettings();
      await showToast({
        style: Toast.Style.Success,
        title: "Opened Wi-Fi Settings",
        message: 'Click "Other…" at the bottom of Wi-Fi Settings to join a hidden or new network.',
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to Open Wi-Fi Settings",
        message: getErrorMessage(error),
      });
    }
  }, []);

  const handleOpenWifiSettings = useCallback(async () => {
    try {
      await openWifiSettings();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to Open Wi-Fi Settings",
        message: getErrorMessage(error),
      });
    }
  }, []);

  const handleSaveAlias = useCallback(
    async (realSsid: string, rawAlias: string) => {
      const result = await setAlias(realSsid, rawAlias);
      const nextStore: AliasStoreData = {
        aliases: result.aliases,
        hiddenOriginals: result.hiddenOriginals,
      };
      setAliasStoreOverride(nextStore);
      if (activeSnapshotRef.current) {
        await updateCachedBundle(activeSnapshotRef.current, nextStore);
      }
      await showToast({
        style: Toast.Style.Success,
        title: result.action === "saved" ? "Saved Nickname" : "Reset Nickname",
        message:
          result.action === "saved" ? `Displayed as "${result.alias}" (original name hidden)` : `Showing "${realSsid}"`,
      });
    },
    [updateCachedBundle],
  );

  const handleResetNetworkName = useCallback(
    async (realSsid: string) => {
      try {
        await removeAlias(realSsid);
        const nextStore = await getAliasStore();
        setAliasStoreOverride(nextStore);
        if (activeSnapshotRef.current) {
          await updateCachedBundle(activeSnapshotRef.current, nextStore);
        }
        await showToast({
          style: Toast.Style.Success,
          title: "Reset Nickname",
          message: `Showing "${realSsid}"`,
        });
      } catch (error) {
        await showFailureToast(error, { title: "Failed to Reset Nickname" });
      }
    },
    [updateCachedBundle],
  );

  const renderActionById = useCallback(
    (
      actionId: RowActionId,
      context: {
        readonly ssid?: string;
        readonly network?: NearbyNetwork;
        readonly isPowerOn: boolean;
        readonly hasAlias?: boolean;
        readonly isOriginalHidden?: boolean;
        readonly currentAlias?: string;
      },
    ) => {
      const targetSsid = context.ssid ?? context.network?.ssid;
      switch (actionId) {
        case "disconnect":
          return (
            <Action
              key="disconnect"
              title="Disconnect"
              icon={Icon.XMarkCircle}
              onAction={() => handleDisconnect(context.ssid)}
            />
          );
        case "connect":
          if (context.network) {
            const net = context.network;
            return <Action key="connect" title="Connect" icon={Icon.Wifi} onAction={() => handleConnectOther(net)} />;
          }
          if (context.ssid) {
            const connectSsid = context.ssid;
            return (
              <Action key="connect" title="Connect" icon={Icon.Wifi} onAction={() => handleConnectKnown(connectSsid)} />
            );
          }
          return null;
        case "rename":
          if (!targetSsid) return null;
          return (
            <Action.Push
              key="rename"
              title={context.hasAlias ? "Edit Nickname" : "Set Nickname"}
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={
                <RenameNetworkForm realSsid={targetSsid} currentAlias={context.currentAlias} onSave={handleSaveAlias} />
              }
            />
          );
        case "reset-name":
          if (!targetSsid || !context.hasAlias) return null;
          return (
            <Action
              key="reset-name"
              title="Reset Nickname"
              icon={Icon.ArrowCounterClockwise}
              onAction={() => void handleResetNetworkName(targetSsid)}
            />
          );
        case "forget":
          if (!context.ssid) return null;
          return (
            <Action
              key="forget"
              title="Forget Network"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => handleForget(context.ssid!)}
            />
          );
        case "refresh":
          return (
            <Action
              key="refresh"
              title="Refresh Networks"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={() => void handleManualRefresh()}
            />
          );
        case "toggle-power":
          return (
            <Action
              key="toggle-power"
              title={context.isPowerOn ? "Turn off Wi-Fi" : "Turn on Wi-Fi"}
              icon={Icon.Power}
              shortcut={{ modifiers: ["cmd", "shift"], key: "w" }}
              onAction={() => handleTogglePower(!context.isPowerOn)}
            />
          );
        case "join-other":
          return (
            <Action
              key="join-other"
              title="Join Other Network…"
              icon={Icon.PlusCircle}
              onAction={handleJoinOtherNetwork}
            />
          );
        case "open-settings":
          return (
            <Action
              key="open-settings"
              title="Open Wi-Fi Settings…"
              icon={Icon.Gear}
              onAction={handleOpenWifiSettings}
            />
          );
      }
    },
    [
      handleConnectKnown,
      handleConnectOther,
      handleDisconnect,
      handleForget,
      handleJoinOtherNetwork,
      handleManualRefresh,
      handleOpenWifiSettings,
      handleResetNetworkName,
      handleSaveAlias,
      handleTogglePower,
    ],
  );

  const renderRowActions = useCallback(
    (
      kind: NetworkRowKind,
      context: {
        readonly ssid?: string;
        readonly network?: NearbyNetwork;
        readonly isPowerOn: boolean;
        readonly hasAlias?: boolean;
        readonly isSaved?: boolean;
        readonly currentAlias?: string;
      },
    ) => {
      const spec = getNetworkRowActionSpec(kind, {
        hasAlias: context.hasAlias,
        isSaved: context.isSaved,
      });
      return (
        <ActionPanel>
          <ActionPanel.Section>
            {renderActionById(spec.primary, context)}
            {spec.secondary.map((id) => renderActionById(id, context))}
          </ActionPanel.Section>
          <ActionPanel.Section>{spec.global.map((id) => renderActionById(id, context))}</ActionPanel.Section>
        </ActionPanel>
      );
    },
    [renderActionById],
  );

  const handleOpenLocationSettings = useCallback(async () => {
    try {
      await openLocationSettings();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to Open Location Settings" });
    }
  }, []);

  const isLoading = isCachedLoading || isScanningFull || isPollingOther || isActing;
  const knownUpdatedSubtitle = formatUpdatedSubtitle(lastKnownUpdatedAt, nowMs);
  const availableUpdatedSubtitle = formatUpdatedSubtitle(lastAvailableUpdatedAt, nowMs);
  const hasKnownOrConnectedRows =
    activeSnapshot !== undefined &&
    (activeSnapshot.hasHiddenConnectedNetwork ||
      activeSnapshot.availableKnownNetworks.length > 0 ||
      activeSnapshot.outOfRangeKnownNetworks.length > 0);
  const hasAnyNormalRow =
    activeSnapshot !== undefined &&
    (hasKnownOrConnectedRows || availableNetworks.length > 0 || activeSnapshot.isRedacted);

  return (
    <List
      isLoading={isLoading}
      filtering={{ keepSectionOrder: true }}
      selectedItemId={selectedItemId}
      onSelectionChange={(id) => setSelectedItemId(id ?? undefined)}
      searchBarPlaceholder="Search Wi-Fi networks..."
    >
      {cachedError && !activeSnapshot ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to Load Wi-Fi Networks"
          description={getErrorMessage(cachedError)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidateCached} />
              <Action title="Open Wi-Fi Settings…" icon={Icon.Gear} onAction={handleOpenWifiSettings} />
            </ActionPanel>
          }
        />
      ) : activeSnapshot?.isRedacted && !hasKnownOrConnectedRows ? (
        <List.EmptyView
          icon={Icon.Lock}
          title="Location Services Permission Required"
          description="macOS redacted nearby Wi-Fi network names from scan results. Press ⌘R to refresh or open Location Services."
          actions={
            <ActionPanel>
              <Action title="Open Location Services…" icon={Icon.Gear} onAction={handleOpenLocationSettings} />
              <Action
                title="Refresh Networks"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void handleManualRefresh()}
              />
              <Action title="Open Wi-Fi Settings…" icon={Icon.Gear} onAction={handleOpenWifiSettings} />
            </ActionPanel>
          }
        />
      ) : activeSnapshot && !activeSnapshot.isPowerOn ? (
        <List.EmptyView
          icon={Icon.WifiDisabled}
          title="Wi-Fi Is Off"
          description="Press Enter to turn on Wi-Fi and scan for nearby networks."
          actions={
            <ActionPanel>
              <Action title="Turn on Wi-Fi" icon={Icon.Power} onAction={() => handleTogglePower(true)} />
              <Action
                title="Refresh Networks"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void handleManualRefresh()}
              />
              <Action title="Open Wi-Fi Settings…" icon={Icon.Gear} onAction={handleOpenWifiSettings} />
            </ActionPanel>
          }
        />
      ) : activeSnapshot && !hasAnyNormalRow ? (
        <List.EmptyView
          icon={Icon.Wifi}
          title="No Wi-Fi Networks Found"
          description="No nearby or known Wi-Fi networks were found. Press ⌘R to scan again or open Wi-Fi Settings."
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                {(["refresh", "toggle-power", "join-other", "open-settings"] as const).map((id) =>
                  renderActionById(id, { isPowerOn: activeSnapshot.isPowerOn }),
                )}
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ) : activeSnapshot ? (
        <>
          <List.Section title="Available Known Networks" subtitle={knownUpdatedSubtitle}>
            {activeSnapshot.hasHiddenConnectedNetwork ? (
              <List.Item
                key="synthetic:__connected_hidden__"
                id="synthetic:__connected_hidden__"
                title="Connected Network"
                subtitle="Name hidden by macOS"
                icon={{ source: Icon.Wifi, tintColor: Color.Green }}
                accessories={[
                  ...(activeSnapshot.currentSecurity !== null
                    ? [
                        getSecurityAccessory(
                          activeSnapshot.currentSecurity !== "Open" && activeSnapshot.currentSecurity !== "OWE",
                          activeSnapshot.currentSecurity,
                        )!,
                      ]
                    : []),
                  ...(activeSnapshot.currentRssi !== null
                    ? [{ text: formatSignalLabel(activeSnapshot.currentRssi) }]
                    : []),
                  { tag: { value: "Connected", color: Color.Green } },
                ]}
                actions={renderRowActions("connected-hidden", { isPowerOn: activeSnapshot.isPowerOn })}
              />
            ) : null}
            {activeSnapshot.availableKnownNetworks.map((item) => {
              const itemId = `known:${item.ssid}`;
              const isConnected = item.status === "connected";
              const display = getNetworkDisplayInfo(item.ssid, activeAliases);
              return (
                <List.Item
                  key={itemId}
                  id={itemId}
                  title={display.title}
                  subtitle={item.security ?? undefined}
                  keywords={display.keywords}
                  icon={isConnected ? { source: Icon.Wifi, tintColor: Color.Green } : Icon.Wifi}
                  accessories={getKnownInRangeAccessories(item)}
                  actions={renderRowActions(isConnected ? "connected" : "saved-in-range", {
                    ssid: item.ssid,
                    isPowerOn: activeSnapshot.isPowerOn,
                    hasAlias: display.hasAlias,
                    isSaved: item.isSaved,
                    currentAlias: display.alias,
                  })}
                />
              );
            })}
          </List.Section>

          <List.Section title="Available Networks" subtitle={availableUpdatedSubtitle}>
            {activeSnapshot.isRedacted ? (
              <List.Item
                key="synthetic:__redacted_scan__"
                id="synthetic:__redacted_scan__"
                title="Location Services Permission Required"
                subtitle="Nearby network names hidden by macOS"
                icon={Icon.Lock}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action title="Open Location Services…" icon={Icon.Gear} onAction={handleOpenLocationSettings} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      {(["refresh", "toggle-power", "join-other", "open-settings"] as const).map((id) =>
                        renderActionById(id, { isPowerOn: activeSnapshot.isPowerOn }),
                      )}
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            ) : null}
            {availableNetworks.map((network) => {
              const itemId = `other:${network.ssid}`;
              const display = getNetworkDisplayInfo(network.ssid, activeAliases);
              return (
                <List.Item
                  key={itemId}
                  id={itemId}
                  title={display.title}
                  subtitle={network.security}
                  keywords={display.keywords}
                  icon={Icon.Wifi}
                  accessories={getAvailableNetworkAccessories(network)}
                  actions={renderRowActions(network.isSecured ? "new-secured" : "new-open", {
                    network,
                    isPowerOn: activeSnapshot.isPowerOn,
                    hasAlias: display.hasAlias,
                    currentAlias: display.alias,
                  })}
                />
              );
            })}
          </List.Section>

          <List.Section title="Known Networks">
            {activeSnapshot.outOfRangeKnownNetworks.map((item) => {
              const itemId = `out:${item.ssid}`;
              const display = getNetworkDisplayInfo(item.ssid, activeAliases);
              return (
                <List.Item
                  key={itemId}
                  id={itemId}
                  title={display.title}
                  keywords={display.keywords}
                  icon={{ source: Icon.WifiDisabled, tintColor: Color.SecondaryText }}
                  accessories={[{ tag: { value: "Out of Range", color: Color.SecondaryText } }]}
                  actions={renderRowActions("saved-out-of-range", {
                    ssid: item.ssid,
                    isPowerOn: activeSnapshot.isPowerOn,
                    hasAlias: display.hasAlias,
                    currentAlias: display.alias,
                  })}
                />
              );
            })}
          </List.Section>
        </>
      ) : null}
    </List>
  );
}
