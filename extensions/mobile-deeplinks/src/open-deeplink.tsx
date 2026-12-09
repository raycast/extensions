import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  Toast,
  confirmAlert,
  showHUD,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useLocalStorage, usePromise } from "@raycast/utils";
import { useCallback, useMemo, useState } from "react";
import { DeviceAppPicker } from "./components/DeviceAppPicker";
import { FavoriteForm } from "./components/FavoriteForm";
import { QrGuideDetail } from "./components/QrGuideDetail";
import {
  TargetSummary,
  fetchTargetSummary,
  listConnectedPhysicalIosDevices,
  openInAndroidDevice,
  openInBootedIosSimulator,
  openInSpecificIosSimulator,
  openOnPhysicalIosDevice,
} from "./devices";
import { getQrCodeFileUrl } from "./qr-cache";
import {
  FAVORITES_KEY,
  FavoriteDeeplink,
  HISTORY_KEY,
  HistoryDeeplink,
  SCHEME_BUNDLE_KEY,
  SchemeBundleMap,
  updateHistory,
} from "./storage";
import {
  deleteFavoriteFromList,
  normalizeSchemeKey,
  removeHistoryItem,
  upsertFavoriteList,
  upsertHistoryList,
} from "./storage-logic";
import {
  buildAdbCommand,
  buildSimctlCommand,
  extractScheme,
  isValidDeeplink,
  normalizeDeeplink,
  parseDeeplinkDetails,
} from "./url";

interface DisplayItem {
  id: string;
  kind: "direct" | "clipboard" | "favorite" | "history";
  title: string;
  subtitle?: string;
  url: string;
  favoriteId?: string;
  lastTarget?: string;
}

function formatSimulatorSummary(targets: TargetSummary | null): string {
  if (!targets) {
    return "Checking...";
  }
  const count = targets.simulators.length;
  if (count === 0) {
    return "None booted";
  }
  return count === 1
    ? `1 booted (${targets.simulators[0].name})`
    : `${count} booted`;
}

function formatPhysicalIosSummary(targets: TargetSummary | null): string {
  if (!targets) {
    return "Checking...";
  }
  const count = targets.physicalIos.length;
  if (count === 0) {
    return "None connected";
  }
  return count === 1
    ? `1 connected (${targets.physicalIos[0].name})`
    : `${count} connected`;
}

function formatAndroidSummary(targets: TargetSummary | null): string {
  if (!targets) {
    return "Checking...";
  }
  if (!targets.adbAvailable) {
    return "adb not installed";
  }
  const count = targets.android.length;
  if (count === 0) {
    return "None connected";
  }
  return count === 1 ? "1 device" : `${count} devices`;
}

export default function OpenDeeplinkCommand(
  props: LaunchProps<{ arguments: Arguments.OpenDeeplink }>,
) {
  const { push } = useNavigation();
  const initialArgUrl = props.arguments?.url?.trim() ?? "";

  const [searchText, setSearchText] = useState<string>(initialArgUrl);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const {
    value: storedFavorites,
    setValue: setFavorites,
    isLoading: isFavoritesLoading,
  } = useLocalStorage<FavoriteDeeplink[]>(FAVORITES_KEY, []);

  const {
    value: storedHistory,
    setValue: setHistory,
    isLoading: isHistoryLoading,
  } = useLocalStorage<HistoryDeeplink[]>(HISTORY_KEY, []);

  const {
    value: storedSchemeBundleMap,
    setValue: setSchemeBundleMap,
    isLoading: isSchemeBundleLoading,
  } = useLocalStorage<SchemeBundleMap>(SCHEME_BUNDLE_KEY, {});

  const favorites = useMemo(
    () => (Array.isArray(storedFavorites) ? storedFavorites : []),
    [storedFavorites],
  );
  const history = useMemo(
    () => (Array.isArray(storedHistory) ? storedHistory : []),
    [storedHistory],
  );
  const schemeBundleMap = useMemo(
    () =>
      storedSchemeBundleMap &&
      typeof storedSchemeBundleMap === "object" &&
      !Array.isArray(storedSchemeBundleMap)
        ? storedSchemeBundleMap
        : {},
    [storedSchemeBundleMap],
  );

  const { data: clipboardUrl = null, isLoading: isClipboardLoading } =
    usePromise(async () => {
      const clipText = await Clipboard.readText().catch(() => undefined);
      if (clipText && isValidDeeplink(clipText)) {
        return normalizeDeeplink(clipText);
      }
      return null;
    });

  const { data: targetsData, revalidate: revalidateTargets } =
    usePromise(fetchTargetSummary);
  const targets = targetsData ?? null;

  const isStorageLoading =
    isFavoritesLoading ||
    isHistoryLoading ||
    isSchemeBundleLoading ||
    isClipboardLoading;

  const refreshTargets = useCallback(
    async (showFeedback = false) => {
      const summary = await revalidateTargets();
      if (showFeedback && summary) {
        await showToast({
          style: Toast.Style.Success,
          title: "Targets refreshed",
          message: `${summary.simulators.length} sim, ${summary.physicalIos.length} iPhone, ${summary.android.length} Android`,
        });
      }
    },
    [revalidateTargets],
  );

  const trimmedSearch = normalizeDeeplink(searchText);
  const directUrl = isValidDeeplink(trimmedSearch) ? trimmedSearch : null;
  const searchLower = trimmedSearch.toLowerCase();

  const directItem: DisplayItem | null = useMemo(() => {
    if (!directUrl) {
      return null;
    }
    const details = parseDeeplinkDetails(directUrl);
    return {
      id: `direct:${directUrl}`,
      kind: "direct",
      title: directUrl,
      subtitle: `${details.scheme}://`,
      url: directUrl,
    };
  }, [directUrl]);

  const clipboardItem: DisplayItem | null = useMemo(() => {
    if (!clipboardUrl) {
      return null;
    }
    if (directUrl && clipboardUrl === directUrl) {
      return null;
    }
    if (
      searchLower.length > 0 &&
      !clipboardUrl.toLowerCase().includes(searchLower)
    ) {
      return null;
    }
    const details = parseDeeplinkDetails(clipboardUrl);
    return {
      id: `clipboard:${clipboardUrl}`,
      kind: "clipboard",
      title: clipboardUrl,
      subtitle: `${details.scheme}://`,
      url: clipboardUrl,
    };
  }, [clipboardUrl, directUrl, searchLower]);

  const favoriteItems: DisplayItem[] = useMemo(() => {
    return favorites
      .filter((fav) => {
        if (!searchLower) {
          return true;
        }
        return (
          fav.label.toLowerCase().includes(searchLower) ||
          fav.url.toLowerCase().includes(searchLower)
        );
      })
      .map((fav) => ({
        id: `fav:${fav.id}`,
        kind: "favorite" as const,
        title: fav.label,
        subtitle: fav.url,
        url: fav.url,
        favoriteId: fav.id,
      }));
  }, [favorites, searchLower]);

  const historyItems: DisplayItem[] = useMemo(() => {
    return history
      .filter((entry) => {
        if (!searchLower) {
          return true;
        }
        return entry.url.toLowerCase().includes(searchLower);
      })
      .map((entry) => ({
        id: `history:${entry.url}`,
        kind: "history" as const,
        title: entry.url,
        subtitle: entry.lastTarget,
        url: entry.url,
        lastTarget: entry.lastTarget,
      }));
  }, [history, searchLower]);

  const allItems = useMemo(() => {
    const items: DisplayItem[] = [];
    if (directItem) {
      items.push(directItem);
    }
    if (clipboardItem) {
      items.push(clipboardItem);
    }
    items.push(...favoriteItems, ...historyItems);
    return items;
  }, [directItem, clipboardItem, favoriteItems, historyItems]);

  const selectedItem = useMemo(() => {
    if (selectedItemId) {
      const found = allItems.find((item) => item.id === selectedItemId);
      if (found) {
        return found;
      }
    }
    return allItems[0] ?? null;
  }, [allItems, selectedItemId]);

  const selectedUrl = selectedItem?.url ?? null;

  const { data: selectedQr, error: selectedQrError } = usePromise(
    async (targetUrl: string) => ({
      url: targetUrl,
      fileUrl: await getQrCodeFileUrl(targetUrl, 220),
    }),
    [selectedUrl ?? ""],
    {
      execute: Boolean(selectedUrl),
      onError: () => {
        // Keep the list usable if QR generation fails transiently
      },
    },
  );

  const persistHistory = useCallback(
    async (url: string, target: string) => {
      await updateHistory(
        (current) => upsertHistoryList(current, url, target),
        setHistory,
      );
    },
    [setHistory],
  );

  const handleOpenBootedSimulator = useCallback(
    async (url: string) => {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Opening in iOS Simulator...",
      });
      try {
        await openInBootedIosSimulator(url);
        toast.hide();
        await persistHistory(url, "iOS Simulator");
        await showHUD("Opened in iOS Simulator");
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to open in iOS Simulator";
        toast.message =
          error instanceof Error
            ? error.message
            : "Check that a simulator is booted.";
      }
    },
    [persistHistory],
  );

  const handleOpenSpecificSimulator = useCallback(
    async (udid: string, name: string, url: string) => {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Opening in ${name}...`,
      });
      try {
        await openInSpecificIosSimulator(udid, url);
        toast.hide();
        await persistHistory(url, name);
        await showHUD(`Opened in ${name}`);
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = `Failed on ${name}`;
        toast.message =
          error instanceof Error ? error.message : "Could not open URL.";
      }
    },
    [persistHistory],
  );

  const handleOpenAndroid = useCallback(
    async (url: string, serial?: string, label?: string) => {
      const targetName = label ?? serial ?? "Android";
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Opening on ${targetName}...`,
      });
      try {
        await openInAndroidDevice(url, serial);
        toast.hide();
        await persistHistory(url, targetName);
        await showHUD(`Opened on ${targetName}`);
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to open on Android";
        toast.message =
          error instanceof Error ? error.message : "Check adb connection.";
      }
    },
    [persistHistory],
  );

  const openDeviceAppPicker = useCallback(
    async (url: string) => {
      const scheme = extractScheme(url);
      const devices =
        targets && targets.physicalIos.length > 0
          ? targets.physicalIos
          : await listConnectedPhysicalIosDevices();

      push(
        <DeviceAppPicker
          url={url}
          scheme={scheme}
          initialDevices={devices}
          rememberedBundleId={schemeBundleMap[scheme]}
          onComplete={async (bundleId, deviceName) => {
            await setSchemeBundleMap({
              ...schemeBundleMap,
              [normalizeSchemeKey(scheme)]: bundleId.trim(),
            });
            if (deviceName) {
              await persistHistory(url, deviceName);
            }
          }}
        />,
      );
    },
    [persistHistory, push, schemeBundleMap, setSchemeBundleMap, targets],
  );

  const handleOpenPhysicalIos = useCallback(
    async (
      url: string,
      specificDeviceId?: string,
      specificDeviceName?: string,
    ) => {
      const scheme = extractScheme(url);
      const rememberedBundleId = schemeBundleMap[scheme];

      const devices =
        targets && targets.physicalIos.length > 0
          ? targets.physicalIos
          : await listConnectedPhysicalIosDevices();

      if (devices.length === 0) {
        await showToast({
          style: Toast.Style.Failure,
          title: "No physical iPhone connected",
          message:
            "Connect a paired iPhone or press Cmd+Shift+Q for the QR code.",
        });
        return;
      }

      if (!rememberedBundleId) {
        await openDeviceAppPicker(url);
        return;
      }

      const targetDevice =
        (specificDeviceId
          ? devices.find((d) => d.udid === specificDeviceId)
          : undefined) ?? devices[0];
      const deviceName = specificDeviceName ?? targetDevice.name;

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Launching on ${deviceName}...`,
        message: rememberedBundleId,
      });

      try {
        await openOnPhysicalIosDevice(
          targetDevice.udid,
          rememberedBundleId,
          url,
        );
        toast.hide();
        await persistHistory(url, deviceName);
        await showHUD(`Opened on ${deviceName}`);
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = `Failed on ${deviceName}`;
        toast.message =
          error instanceof Error
            ? error.message
            : "Check device lock state or app bundle ID.";
      }
    },
    [openDeviceAppPicker, persistHistory, schemeBundleMap, targets],
  );

  const handleCopyUrl = useCallback(
    async (url: string) => {
      await Clipboard.copy(url);
      await persistHistory(url, "Copied");
      await showHUD("Copied URL to clipboard");
    },
    [persistHistory],
  );

  const handleSaveFavorite = useCallback(
    async (input: { id?: string; label: string; url: string }) => {
      await setFavorites(upsertFavoriteList(favorites, input));
    },
    [favorites, setFavorites],
  );

  const handleDeleteFavorite = useCallback(
    async (id: string, label: string) => {
      const confirmed = await confirmAlert({
        title: "Delete Favorite",
        message: `Remove "${label}" from your saved deeplinks?`,
        primaryAction: {
          title: "Delete",
          style: Alert.ActionStyle.Destructive,
        },
      });
      if (!confirmed) {
        return;
      }
      await setFavorites(deleteFavoriteFromList(favorites, id));
      await showToast({
        style: Toast.Style.Success,
        title: "Favorite deleted",
      });
    },
    [favorites, setFavorites],
  );

  const handleRemoveHistoryItem = useCallback(
    async (url: string) => {
      const confirmed = await confirmAlert({
        title: "Remove from History",
        message: `Remove "${url}" from your recent deeplink history?`,
        primaryAction: {
          title: "Remove",
          style: Alert.ActionStyle.Destructive,
        },
      });
      if (!confirmed) {
        return;
      }
      await updateHistory(
        (current) => removeHistoryItem(current, url),
        setHistory,
      );
      await showToast({
        style: Toast.Style.Success,
        title: "Removed from history",
      });
    },
    [setHistory],
  );

  const handleClearHistory = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Clear Recent History",
      message: "Remove all recent deeplink history entries?",
      primaryAction: {
        title: "Clear History",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) {
      return;
    }
    await updateHistory(() => [], setHistory);
    await showToast({ style: Toast.Style.Success, title: "History cleared" });
  }, [setHistory]);

  function renderDetail(url: string) {
    const details = parseDeeplinkDetails(url);
    const qrFileUrl = selectedQr?.url === url ? selectedQr.fileUrl : undefined;
    const qrFailed = Boolean(
      selectedQrError && selectedUrl === url && !qrFileUrl,
    );
    const rememberedBundle = schemeBundleMap[details.scheme];

    const qrBlock = qrFileUrl
      ? `![QR Code](${qrFileUrl})`
      : qrFailed
        ? "_Could not generate QR code._"
        : "_Generating QR code..._";

    const markdown = [
      qrBlock,
      "",
      "```",
      url,
      "```",
      "",
      "Scan the QR code with the iPhone camera, press `⌘I` for devicectl, or press `⌘⇧C` to copy and paste in Safari.",
    ].join("\n");

    return (
      <List.Item.Detail
        markdown={markdown}
        metadata={
          <List.Item.Detail.Metadata>
            <List.Item.Detail.Metadata.Label
              title="Scheme"
              text={details.scheme ? `${details.scheme}://` : "Unknown"}
            />
            <List.Item.Detail.Metadata.Label
              title="Host / Path"
              text={details.hostAndPath}
            />
            <List.Item.Detail.Metadata.Label
              title="Query Params"
              text={String(details.queryParamCount)}
            />
            {rememberedBundle && (
              <List.Item.Detail.Metadata.Label
                title={`iPhone App (${details.scheme})`}
                text={rememberedBundle}
              />
            )}
            <List.Item.Detail.Metadata.Separator />
            <List.Item.Detail.Metadata.Label
              title="iOS Simulators"
              text={formatSimulatorSummary(targets)}
            />
            <List.Item.Detail.Metadata.Label
              title="Physical iOS"
              text={formatPhysicalIosSummary(targets)}
            />
            <List.Item.Detail.Metadata.Label
              title="Android (adb)"
              text={formatAndroidSummary(targets)}
            />
          </List.Item.Detail.Metadata>
        }
      />
    );
  }

  function renderActions(item: DisplayItem) {
    const scheme = extractScheme(item.url);
    const rememberedBundle = schemeBundleMap[scheme];
    const matchingFavorite = item.favoriteId
      ? favorites.find((fav) => fav.id === item.favoriteId)
      : favorites.find((fav) => fav.url === item.url);

    return (
      <ActionPanel>
        <ActionPanel.Section title="Launch Deeplink">
          <Action
            title="Open in iOS Simulator"
            icon={Icon.Mobile}
            onAction={() => handleOpenBootedSimulator(item.url)}
          />
          {targets && targets.simulators.length > 0 && (
            <ActionPanel.Submenu
              title="Open in Specific iOS Simulator"
              icon={Icon.List}
            >
              {targets.simulators.map((sim) => (
                <Action
                  key={sim.udid}
                  title={`${sim.name} (${sim.runtime})`}
                  icon={Icon.Mobile}
                  onAction={() =>
                    handleOpenSpecificSimulator(sim.udid, sim.name, item.url)
                  }
                />
              ))}
            </ActionPanel.Submenu>
          )}
          <Action
            title="Open in Android Emulator / Device"
            icon={Icon.Phone}
            shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
            onAction={() => handleOpenAndroid(item.url)}
          />
          {targets && targets.android.length > 1 && (
            <ActionPanel.Submenu
              title="Open in Specific Android Device"
              icon={Icon.Phone}
            >
              {targets.android.map((device) => (
                <Action
                  key={device.serial}
                  title={
                    device.model
                      ? `${device.model} (${device.serial})`
                      : device.serial
                  }
                  icon={Icon.Phone}
                  onAction={() =>
                    handleOpenAndroid(
                      item.url,
                      device.serial,
                      device.model ?? device.serial,
                    )
                  }
                />
              ))}
            </ActionPanel.Submenu>
          )}
          <Action
            title={
              rememberedBundle
                ? `Open on Physical iPhone (${rememberedBundle})`
                : "Open on Physical iPhone"
            }
            icon={Icon.Mobile}
            shortcut={{ modifiers: ["cmd"], key: "i" }}
            onAction={() => handleOpenPhysicalIos(item.url)}
          />
          {targets && targets.physicalIos.length > 1 && rememberedBundle && (
            <ActionPanel.Submenu
              title="Open on Specific Physical iPhone"
              icon={Icon.Mobile}
            >
              {targets.physicalIos.map((device) => (
                <Action
                  key={device.udid}
                  title={
                    device.model
                      ? `${device.name} (${device.model})`
                      : device.name
                  }
                  icon={Icon.Mobile}
                  onAction={() =>
                    handleOpenPhysicalIos(item.url, device.udid, device.name)
                  }
                />
              ))}
            </ActionPanel.Submenu>
          )}
          <Action
            title={`Choose iPhone App for ${scheme}://…`}
            icon={Icon.AppWindowGrid2x2}
            onAction={() => openDeviceAppPicker(item.url)}
          />
          <Action
            title="Show Large QR Code & Physical iPhone Guide"
            icon={Icon.Maximize}
            shortcut={{ modifiers: ["cmd", "shift"], key: "q" }}
            onAction={() =>
              push(
                <QrGuideDetail
                  url={item.url}
                  rememberedBundleId={rememberedBundle}
                  onOpenSimulator={() => handleOpenBootedSimulator(item.url)}
                  onOpenAndroid={() => handleOpenAndroid(item.url)}
                  onOpenPhysicalIos={() => handleOpenPhysicalIos(item.url)}
                  onCopyUrl={() => handleCopyUrl(item.url)}
                />,
              )
            }
          />
        </ActionPanel.Section>

        <ActionPanel.Section title="Clipboard & Favorites">
          <Action
            title="Copy URL (iPhone / Safari)"
            icon={Icon.Clipboard}
            shortcut={Keyboard.Shortcut.Common.Copy}
            onAction={() => handleCopyUrl(item.url)}
          />
          <Action
            title={matchingFavorite ? "Edit Favorite" : "Save as Favorite"}
            icon={Icon.Star}
            shortcut={Keyboard.Shortcut.Common.Save}
            onAction={() =>
              push(
                <FavoriteForm
                  initialId={matchingFavorite?.id}
                  initialLabel={matchingFavorite?.label ?? ""}
                  initialUrl={item.url}
                  onSave={handleSaveFavorite}
                />,
              )
            }
          />
          <Action
            title="New Favorite"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={() => push(<FavoriteForm onSave={handleSaveFavorite} />)}
          />
        </ActionPanel.Section>

        <ActionPanel.Section title="CLI Commands">
          <Action.CopyToClipboard
            title="Copy Simctl Command"
            icon={Icon.Terminal}
            content={buildSimctlCommand(item.url)}
          />
          <Action.CopyToClipboard
            title="Copy ADB Command"
            icon={Icon.Terminal}
            content={buildAdbCommand(item.url)}
          />
        </ActionPanel.Section>

        <ActionPanel.Section title="Manage">
          {item.kind === "favorite" && item.favoriteId && (
            <Action
              title="Delete Favorite"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["ctrl"], key: "x" }}
              onAction={() =>
                handleDeleteFavorite(item.favoriteId as string, item.title)
              }
            />
          )}
          {item.kind === "history" && (
            <Action
              title="Remove from History"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["ctrl"], key: "x" }}
              onAction={() => handleRemoveHistoryItem(item.url)}
            />
          )}
          {history.length > 0 && (
            <Action
              title="Clear Recent History"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={handleClearHistory}
            />
          )}
          <Action
            title="Refresh Targets"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => refreshTargets(true)}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  return (
    <List
      isShowingDetail={allItems.length > 0}
      isLoading={isStorageLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      onSelectionChange={setSelectedItemId}
      searchBarPlaceholder="Paste or type any deeplink (scheme://... or https://...)"
      actions={
        <ActionPanel>
          <Action
            title="New Favorite"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={() => push(<FavoriteForm onSave={handleSaveFavorite} />)}
          />
          <Action
            title="Refresh Targets"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => refreshTargets(true)}
          />
        </ActionPanel>
      }
    >
      {directItem && (
        <List.Section title="Direct URL">
          <List.Item
            key={directItem.id}
            id={directItem.id}
            title={directItem.title}
            icon={{ source: Icon.Link, tintColor: Color.Blue }}
            detail={renderDetail(directItem.url)}
            actions={renderActions(directItem)}
          />
        </List.Section>
      )}

      {clipboardItem && (
        <List.Section title="From Clipboard">
          <List.Item
            key={clipboardItem.id}
            id={clipboardItem.id}
            title={clipboardItem.title}
            icon={{ source: Icon.Clipboard, tintColor: Color.Purple }}
            detail={renderDetail(clipboardItem.url)}
            actions={renderActions(clipboardItem)}
          />
        </List.Section>
      )}

      {favoriteItems.length > 0 && (
        <List.Section title="Favorites" subtitle={`${favoriteItems.length}`}>
          {favoriteItems.map((item) => (
            <List.Item
              key={item.id}
              id={item.id}
              title={item.title}
              icon={{ source: Icon.Star, tintColor: Color.Yellow }}
              detail={renderDetail(item.url)}
              actions={renderActions(item)}
            />
          ))}
        </List.Section>
      )}

      {historyItems.length > 0 && (
        <List.Section
          title="Recent History"
          subtitle={`${historyItems.length}`}
        >
          {historyItems.map((item) => (
            <List.Item
              key={item.id}
              id={item.id}
              title={item.title}
              icon={{ source: Icon.Clock, tintColor: Color.SecondaryText }}
              detail={renderDetail(item.url)}
              actions={renderActions(item)}
            />
          ))}
        </List.Section>
      )}

      {allItems.length === 0 && (
        <List.EmptyView
          icon={Icon.Link}
          title={
            trimmedSearch.length > 0
              ? "No matching favorites or valid deeplink"
              : "Paste or type any mobile deeplink"
          }
          description={
            trimmedSearch.length > 0
              ? "Type a complete URI such as myapp://path or https://example.com to launch it immediately."
              : "Paste or type any scheme://... or https://... URL in the search bar (or copy one to your clipboard) to open it on iOS Simulator, Android Emulator, or a physical iPhone."
          }
          actions={
            <ActionPanel>
              <Action
                title="New Favorite"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={() =>
                  push(<FavoriteForm onSave={handleSaveFavorite} />)
                }
              />
              <Action
                title="Refresh Targets"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => refreshTargets(true)}
              />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
