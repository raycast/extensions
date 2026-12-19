import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Grid,
  Icon,
  Keyboard,
  LaunchProps,
  LaunchType,
  Toast,
  closeMainWindow,
  confirmAlert,
  getPreferenceValues,
  showHUD,
  showToast,
  useNavigation,
} from "@raycast/api";
import { createDeeplink, showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CURATED_TV_APPS,
  TvAppDefinition,
  findAppByNameOrId,
  generateAppBannerDataUri,
  paletteForPackage,
} from "./core/app-catalog";
import {
  UnifiedDeviceRecord,
  getScannedAppsForTv,
  getSonyPsk,
  listCustomApps,
  patchPairedTv,
  removeCustomApp,
  resolveActiveTv,
  saveCustomApp,
  saveScannedAppsForTv,
  setSonyPsk,
} from "./core/device-registry";
import { launchScannedTvApp, launchTvApp, openUrlOrMediaOnTv } from "./core/router";
import { safeLaunchCommand } from "./core/safe-launch";
import {
  ScannedTvApp,
  discoverAdbPortsForTv,
  pairWirelessAdb,
  resolveAdbBinaryPath,
  scanInstalledAppsViaAdb,
  tryScanSonyBraviaApps,
} from "./protocols/adb/adb-scanner";

function ScanTvAppsWizard(props: { tv: UnifiedDeviceRecord; adbPath?: string; onScanned: () => void }) {
  const { pop } = useNavigation();
  const [connectPort, setConnectPort] = useState(String(props.tv.endpoints.adbPort ?? "5555"));
  const [pairingPort, setPairingPort] = useState("");
  const [pairingCode, setPairingCode] = useState("");
  const [sonyPskInput, setSonyPskInput] = useState("");
  const [scanning, setScanning] = useState(false);

  const { isLoading: probingPorts } = usePromise(
    async (tvId: string, tvIp: string) => {
      const [ports, savedPsk] = await Promise.all([discoverAdbPortsForTv(tvIp), getSonyPsk(tvId)]);
      if (ports.connectPort) setConnectPort(String(ports.connectPort));
      else if (ports.hasPort5555) setConnectPort("5555");
      if (ports.pairingPort) setPairingPort(String(ports.pairingPort));
      if (savedPsk) setSonyPskInput(savedPsk);
    },
    [props.tv.id, props.tv.endpoints.ip]
  );

  async function handleScan() {
    setScanning(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Scanning installed apps on ${props.tv.name}…`,
    });

    try {
      const sonyApps = await tryScanSonyBraviaApps(props.tv.endpoints.ip, sonyPskInput);
      if (sonyApps.length > 0) {
        if (sonyPskInput.trim()) {
          await setSonyPsk(props.tv.id, sonyPskInput.trim());
        }
        await saveScannedAppsForTv(props.tv.id, sonyApps);
        toast.style = Toast.Style.Success;
        toast.title = `Found ${sonyApps.length} installed apps`;
        toast.message = "Scanned via Sony Bravia IP Control";
        props.onScanned();
        pop();
        return;
      }

      if (!props.adbPath) {
        throw new Error(
          "ADB was not found on your Mac. Run `brew install --cask android-platform-tools` in Terminal (or set Custom ADB Binary Path in preferences)."
        );
      }

      if (pairingPort.trim() && pairingCode.trim()) {
        toast.title = "Pairing Wireless Debugging…";
        await pairWirelessAdb(props.adbPath, props.tv.endpoints.ip, parseInt(pairingPort.trim(), 10), pairingCode);
      }

      toast.title = "Fetching installed TV apps…";
      const preferredPort = parseInt(connectPort.trim(), 10) || undefined;
      const { apps, connectedPort } = await scanInstalledAppsViaAdb(
        props.adbPath,
        props.tv.endpoints.ip,
        preferredPort
      );

      if (apps.length === 0) {
        throw new Error("Connected to TV, but no launchable apps were returned.");
      }

      await patchPairedTv(props.tv.id, (latest) => ({
        ...latest,
        endpoints: {
          ...latest.endpoints,
          adbPort: connectedPort,
        },
      }));
      await saveScannedAppsForTv(props.tv.id, apps);

      toast.style = Toast.Style.Success;
      toast.title = `Scanned ${apps.length} installed apps!`;
      toast.message = props.tv.name;
      props.onScanned();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "App scan failed" });
    } finally {
      setScanning(false);
    }
  }

  return (
    <Form
      isLoading={probingPorts || scanning}
      navigationTitle={`Scan Apps on ${props.tv.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Connect & Scan Installed Apps" icon={Icon.MagnifyingGlass} onSubmit={handleScan} />
          {!props.adbPath && (
            <Action.CopyToClipboard
              title="Copy Homebrew Install Command"
              content="brew install --cask android-platform-tools"
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Description
        title="Scan Exact Installed Apps from Your TV"
        text={
          props.adbPath
            ? `ADB detected (${props.adbPath}).\n• Android 11–14+ TVs: Open TV Settings → System → Developer Options → Wireless Debugging → ON. Enter the IP Port shown there below (if pairing for the first time, select 'Pair device with pairing code' on TV and fill in Pairing Port + 6-Digit Code).\n• Android 9/10 / Shield / Mi Box: Enable USB/Network Debugging (Port 5555) and submit.`
            : "Install Android Platform Tools (`brew install --cask android-platform-tools`) to scan apps over Wireless Debugging, or enter your Sony Bravia Pre-Shared Key below."
        }
      />
      <Form.TextField
        id="connectPort"
        title="TV Debugging Port"
        placeholder="e.g. 5555 or 41825 (shown on Wireless Debugging screen)"
        value={connectPort}
        onChange={setConnectPort}
      />
      <Form.Separator />
      <Form.Description
        title="First-Time Android 11+ Wireless Pairing (Optional)"
        text="Only required once if this Mac isn't listed under Paired Devices in Wireless Debugging."
      />
      <Form.TextField
        id="pairingPort"
        title="Pairing Port (Optional)"
        placeholder="e.g. 37199"
        value={pairingPort}
        onChange={setPairingPort}
      />
      <Form.TextField
        id="pairingCode"
        title="6-Digit Pairing Code (Optional)"
        placeholder="e.g. 482910"
        value={pairingCode}
        onChange={setPairingCode}
      />
      <Form.Separator />
      <Form.PasswordField
        id="sonyPsk"
        title="Sony Bravia PSK (Optional)"
        placeholder="Zero-ADB scan on Sony Bravia TVs"
        value={sonyPskInput}
        onChange={setSonyPskInput}
      />
    </Form>
  );
}

function AddCustomAppForm(props: { onSaved: () => void }) {
  const { pop } = useNavigation();
  const [name, setName] = useState("");
  const [appLinkUri, setAppLinkUri] = useState("");
  const [packageId, setPackageId] = useState("");

  async function handleSubmit() {
    if (!name.trim() || !appLinkUri.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Name and App Link URI are required",
      });
      return;
    }

    const slug = `custom-${name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")}`;
    const pkg = packageId.trim() || slug;
    const custom: TvAppDefinition = {
      id: slug,
      name: name.trim(),
      packageId: pkg,
      category: "Streaming",
      appLinkUri: appLinkUri.trim(),
      bannerColors: paletteForPackage(pkg),
      badgeText: name.trim().slice(0, 4).toUpperCase(),
      keywords: ["custom"],
    };

    await saveCustomApp(custom);
    await showToast({ style: Toast.Style.Success, title: `Added ${custom.name}` });
    props.onSaved();
    pop();
  }

  return (
    <Form
      navigationTitle="Add Custom TV App Link"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Custom TV App" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="App Name" placeholder="e.g. JioCinema / F1 TV" value={name} onChange={setName} />
      <Form.TextField
        id="appLinkUri"
        title="App Link or Scheme URI"
        placeholder="e.g. https://www.jiocinema.com"
        value={appLinkUri}
        onChange={setAppLinkUri}
      />
      <Form.TextField
        id="packageId"
        title="Android Package ID (Optional)"
        placeholder="e.g. com.jio.media.stb.ondemand"
        value={packageId}
        onChange={setPackageId}
      />
    </Form>
  );
}

function generateScanActionBanner(): string {
  return generateAppBannerDataUri({
    name: "Scan TV Apps",
    badgeText: "SCAN",
    bannerColors: ["#38BDF8", "#2563EB", "#1E1B4B"],
  });
}

export default function AppsCommand(props: LaunchProps<{ arguments: Arguments.Apps }>) {
  const prefs = getPreferenceValues<Preferences>();
  const adbPath = resolveAdbBinaryPath(prefs.adbPath);
  const directAppArg = props.arguments?.appId?.trim();

  const [viewFilter, setViewFilter] = useState<string>("auto");
  const handledDirectArgRef = useRef(false);

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async () => {
      const [tv, custom] = await Promise.all([resolveActiveTv(), listCustomApps()]);
      let scanned: ScannedTvApp[] = [];
      if (tv) {
        scanned = await getScannedAppsForTv(tv.id);
        if (scanned.length === 0) {
          const sonyPsk = await getSonyPsk(tv.id);
          const sony = await tryScanSonyBraviaApps(tv.endpoints.ip, sonyPsk);
          if (sony.length > 0) {
            scanned = sony;
            await saveScannedAppsForTv(tv.id, sony);
          }
        }
      }
      return { tv, scanned, custom };
    },
    [],
    { keepPreviousData: true }
  );

  const activeTv = data?.tv;
  const scannedApps = data?.scanned ?? [];
  const customApps = data?.custom ?? [];

  // Always resolve fresh `resolveActiveTv()` from LocalStorage before firing a Quicklink (`directAppArg`),
  // never relying on stale cached room data from a previous render!
  useEffect(() => {
    if (!directAppArg || handledDirectArgRef.current) return;
    handledDirectArgRef.current = true;

    (async () => {
      try {
        const freshTv = await resolveActiveTv();
        if (!freshTv) {
          await showToast({
            style: Toast.Style.Failure,
            title: "No Android TV Paired",
            message: "Pair an Android TV first in 'Pair & Manage Android TVs'.",
          });
          return;
        }
        const [freshScanned, freshCustom] = await Promise.all([getScannedAppsForTv(freshTv.id), listCustomApps()]);

        const hitScanned = freshScanned.find(
          (s) => s.packageId === directAppArg || s.name.toLowerCase() === directAppArg.toLowerCase()
        );
        if (hitScanned) {
          await launchScannedTvApp(hitScanned, freshTv);
          await showHUD(`Launched ${hitScanned.name} on ${freshTv.name}`);
          await closeMainWindow();
          return;
        }

        const target = freshCustom.find((a) => a.id === directAppArg) ?? findAppByNameOrId(directAppArg);
        if (target) {
          await launchTvApp(target, freshTv);
          await showHUD(`Launched ${target.name} on ${freshTv.name}`);
          await closeMainWindow();
        }
      } catch (err) {
        await showFailureToast(err, { title: "Failed to launch TV app" });
      }
    })();
  }, [directAppArg]);

  const handleQuickRescan = useCallback(async () => {
    if (!activeTv || !adbPath) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: `Refreshing apps from ${activeTv.name}…` });
    try {
      const { apps, connectedPort } = await scanInstalledAppsViaAdb(
        adbPath,
        activeTv.endpoints.ip,
        activeTv.endpoints.adbPort
      );
      await patchPairedTv(activeTv.id, (latest) => ({
        ...latest,
        endpoints: { ...latest.endpoints, adbPort: connectedPort },
      }));
      await saveScannedAppsForTv(activeTv.id, apps);
      revalidate();
      toast.style = Toast.Style.Success;
      toast.title = `Refreshed ${apps.length} installed apps`;
    } catch (err) {
      await showFailureToast(err, { title: "Could not refresh via ADB" });
    }
  }, [activeTv, adbPath, revalidate]);

  if (error && !data) {
    return (
      <Grid columns={4} aspectRatio="16/9" fit={Grid.Fit.Fill}>
        <Grid.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could Not Load TV Apps"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.RotateAntiClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </Grid>
    );
  }

  const showScanned = viewFilter === "scanned" || (viewFilter === "auto" && scannedApps.length > 0);
  const showCatalog = viewFilter === "catalog" || (viewFilter === "auto" && scannedApps.length === 0);

  return (
    <Grid
      columns={4}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      isLoading={isLoading}
      searchBarPlaceholder={
        activeTv
          ? scannedApps.length > 0
            ? `Search ${scannedApps.length} installed apps on ${activeTv.name}…`
            : `Launch or scan installed apps on ${activeTv.name}…`
          : "Pair an Android TV first…"
      }
      searchBarAccessory={
        <Grid.Dropdown tooltip="App Source" value={viewFilter} onChange={setViewFilter}>
          <Grid.Dropdown.Item
            title={scannedApps.length > 0 ? `Installed on TV (${scannedApps.length})` : "All TV Apps"}
            value="auto"
            icon={Icon.CheckCircle}
          />
          {scannedApps.length > 0 && (
            <Grid.Dropdown.Item title="Streaming Catalog" value="catalog" icon={Icon.AppWindowGrid3x3} />
          )}
        </Grid.Dropdown>
      }
    >
      {showScanned && scannedApps.length > 0 && (
        <Grid.Section title={`Installed on ${activeTv?.name ?? "TV"}`} subtitle={`${scannedApps.length} apps`}>
          {scannedApps.map((app) => {
            const quicklinkUrl = createDeeplink({
              command: "apps",
              arguments: { appId: app.packageId },
            });
            const bannerUri = generateAppBannerDataUri({
              name: app.name,
              bannerColors: paletteForPackage(app.packageId),
              iconDataUri: app.iconDataUri,
            });

            return (
              <Grid.Item
                key={app.packageId}
                title={app.name}
                keywords={[app.packageId]}
                content={{ source: bannerUri }}
                actions={
                  <ActionPanel>
                    <Action
                      title={`Launch ${app.name}`}
                      icon={Icon.Play}
                      onAction={async () => {
                        if (!activeTv) return;
                        const toast = await showToast({
                          style: Toast.Style.Animated,
                          title: `Opening ${app.name}…`,
                        });
                        try {
                          const res = await launchScannedTvApp(app, activeTv);
                          toast.style = Toast.Style.Success;
                          toast.title = `Launched ${app.name}`;
                          toast.message = res.method;
                          await closeMainWindow();
                        } catch (err) {
                          await showFailureToast(err, { title: `Could not launch ${app.name}` });
                        }
                      }}
                    />
                    <Action.CreateQuicklink
                      title={`Create Quicklink for ${app.name}`}
                      icon={Icon.Link}
                      quicklink={{
                        name: `Open ${app.name} on TV`,
                        link: quicklinkUrl,
                      }}
                    />
                    {adbPath && (
                      <Action
                        title="Refresh Installed Apps Now"
                        icon={Icon.RotateAntiClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={handleQuickRescan}
                      />
                    )}
                    {activeTv && (
                      <Action.Push
                        title="Configure TV App Scanner / Ports…"
                        icon={Icon.Gear}
                        shortcut={{ modifiers: ["opt"], key: "s" }}
                        target={<ScanTvAppsWizard tv={activeTv} adbPath={adbPath} onScanned={revalidate} />}
                      />
                    )}
                    <Action
                      title="Open in Play Store on TV"
                      icon={Icon.Download}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                      onAction={async () => {
                        try {
                          await openUrlOrMediaOnTv(`market://details?id=${app.packageId}`, { targetTv: activeTv });
                          await closeMainWindow();
                        } catch (err) {
                          await showFailureToast(err, { title: "Could not open Play Store on TV" });
                        }
                      }}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </Grid.Section>
      )}

      {showCatalog && (
        <Grid.Section
          title={scannedApps.length > 0 ? "Streaming Catalog" : "Apps"}
          subtitle={scannedApps.length === 0 ? "Select 'Scan TV Apps' to load your TV's exact apps" : undefined}
        >
          {activeTv && scannedApps.length === 0 && (
            <Grid.Item
              id="scan-installed-tv-apps"
              title="Scan Installed TV Apps"
              subtitle="Load Exact Apps"
              content={{ source: generateScanActionBanner() }}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Scan Installed Apps from TV…"
                    icon={Icon.MagnifyingGlass}
                    target={<ScanTvAppsWizard tv={activeTv} adbPath={adbPath} onScanned={revalidate} />}
                  />
                  <Action.Push
                    title="Add Custom App Deep Link…"
                    icon={Icon.Plus}
                    shortcut={Keyboard.Shortcut.Common.New}
                    target={<AddCustomAppForm onSaved={revalidate} />}
                  />
                </ActionPanel>
              }
            />
          )}

          {[...CURATED_TV_APPS, ...customApps].map((app) => {
            const isCustom = app.id.startsWith("custom-");
            const quicklinkUrl = createDeeplink({
              command: "apps",
              arguments: { appId: app.id },
            });

            return (
              <Grid.Item
                key={app.id}
                title={app.name}
                subtitle={app.category}
                keywords={[...app.keywords, app.packageId]}
                content={{ source: generateAppBannerDataUri(app) }}
                actions={
                  <ActionPanel>
                    <Action
                      title={`Launch ${app.name}`}
                      icon={Icon.Play}
                      onAction={async () => {
                        if (!activeTv) {
                          await safeLaunchCommand({ name: "manage-tvs", type: LaunchType.UserInitiated });
                          return;
                        }
                        const toast = await showToast({
                          style: Toast.Style.Animated,
                          title: `Opening ${app.name}…`,
                        });
                        try {
                          const res = await launchTvApp(app, activeTv);
                          toast.style = Toast.Style.Success;
                          toast.title = `Launched ${app.name}`;
                          toast.message = res.method;
                          await closeMainWindow();
                        } catch (err) {
                          await showFailureToast(err, { title: `Could not launch ${app.name}` });
                        }
                      }}
                    />
                    {activeTv && (
                      <Action.Push
                        title="Scan Installed Apps from TV…"
                        icon={Icon.MagnifyingGlass}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        target={<ScanTvAppsWizard tv={activeTv} adbPath={adbPath} onScanned={revalidate} />}
                      />
                    )}
                    <Action.CreateQuicklink
                      title={`Create Quicklink for ${app.name}`}
                      icon={Icon.Link}
                      quicklink={{
                        name: `Open ${app.name} on TV`,
                        link: quicklinkUrl,
                      }}
                    />
                    <Action.Push
                      title="Add Custom App Deep Link…"
                      icon={Icon.Plus}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={<AddCustomAppForm onSaved={revalidate} />}
                    />
                    {isCustom && (
                      <Action
                        title="Delete Custom App"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={async () => {
                          if (
                            await confirmAlert({
                              title: `Delete ${app.name}?`,
                              message: "This custom TV app link will be permanently removed.",
                              primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                            })
                          ) {
                            await removeCustomApp(app.id);
                            revalidate();
                          }
                        }}
                      />
                    )}
                  </ActionPanel>
                }
              />
            );
          })}
        </Grid.Section>
      )}
    </Grid>
  );
}
