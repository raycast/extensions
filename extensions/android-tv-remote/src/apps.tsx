import {
  Action,
  ActionPanel,
  Form,
  Grid,
  Icon,
  LaunchProps,
  LaunchType,
  Toast,
  closeMainWindow,
  getPreferenceValues,
  launchCommand,
  showHUD,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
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
  listCustomApps,
  removeCustomApp,
  resolveActiveTv,
  saveCustomApp,
  saveScannedAppsForTv,
  upsertPairedTv,
} from "./core/device-registry";
import { ExtensionPreferences, launchScannedTvApp, launchTvApp, openUrlOrMediaOnTv } from "./core/router";
import {
  ScannedTvApp,
  discoverAdbPortsForTv,
  pairWirelessAdb,
  resolveAdbBinaryPath,
  scanInstalledAppsViaAdb,
  tryScanSonyBraviaApps,
} from "./protocols/adb/adb-scanner";

function ScanTvAppsWizard(props: {
  tv: UnifiedDeviceRecord;
  adbPath?: string;
  onScanned: (apps: ScannedTvApp[], updatedTv: UnifiedDeviceRecord) => void;
}) {
  const { pop } = useNavigation();
  const [connectPort, setConnectPort] = useState(String(props.tv.endpoints.adbPort ?? "5555"));
  const [pairingPort, setPairingPort] = useState("");
  const [pairingCode, setPairingCode] = useState("");
  const [sonyPsk, setSonyPsk] = useState(props.tv.sonyPsk ?? "");
  const [probingPorts, setProbingPorts] = useState(true);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const ports = await discoverAdbPortsForTv(props.tv.endpoints.ip);
        if (!mounted) return;
        if (ports.connectPort) setConnectPort(String(ports.connectPort));
        else if (ports.hasPort5555) setConnectPort("5555");
        if (ports.pairingPort) setPairingPort(String(ports.pairingPort));
      } finally {
        if (mounted) setProbingPorts(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [props.tv.endpoints.ip]);

  async function handleScan() {
    setScanning(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Scanning installed apps on ${props.tv.name}…`,
    });

    try {
      const sonyApps = await tryScanSonyBraviaApps(props.tv.endpoints.ip, sonyPsk);
      if (sonyApps.length > 0) {
        const updatedTv: UnifiedDeviceRecord = {
          ...props.tv,
          sonyPsk: sonyPsk.trim() || props.tv.sonyPsk,
        };
        await upsertPairedTv(updatedTv, false);
        await saveScannedAppsForTv(updatedTv.id, sonyApps);
        toast.style = Toast.Style.Success;
        toast.title = `Found ${sonyApps.length} installed apps`;
        toast.message = "Scanned via Sony Bravia IP Control";
        props.onScanned(sonyApps, updatedTv);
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

      toast.title = "Fetching installed TV apps & artwork…";
      const preferredPort = parseInt(connectPort.trim(), 10) || undefined;
      const { apps, connectedPort } = await scanInstalledAppsViaAdb(
        props.adbPath,
        props.tv.endpoints.ip,
        preferredPort
      );

      if (apps.length === 0) {
        throw new Error("Connected to TV, but no launchable apps were returned.");
      }

      const updatedTv: UnifiedDeviceRecord = {
        ...props.tv,
        endpoints: {
          ...props.tv.endpoints,
          adbPort: connectedPort,
        },
      };
      await upsertPairedTv(updatedTv, false);
      await saveScannedAppsForTv(updatedTv.id, apps);

      toast.style = Toast.Style.Success;
      toast.title = `Scanned ${apps.length} installed apps!`;
      toast.message = props.tv.name;
      props.onScanned(apps, updatedTv);
      pop();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "App scan failed";
      toast.message = err instanceof Error ? err.message : String(err);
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
        value={sonyPsk}
        onChange={setSonyPsk}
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
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const adbPath = resolveAdbBinaryPath(prefs.adbPath);
  const directAppArg = props.arguments?.appId?.trim();

  const [activeTv, setActiveTv] = useState<UnifiedDeviceRecord | undefined>();
  const [scannedApps, setScannedApps] = useState<ScannedTvApp[]>([]);
  const [customApps, setCustomApps] = useState<TvAppDefinition[]>([]);
  const [viewFilter, setViewFilter] = useState<string>("auto");
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [tv, custom] = await Promise.all([resolveActiveTv(), listCustomApps()]);
    setActiveTv(tv);
    setCustomApps(custom);

    let scanned: ScannedTvApp[] = [];
    if (tv) {
      scanned = await getScannedAppsForTv(tv.id);
      if (scanned.length === 0) {
        const sony = await tryScanSonyBraviaApps(tv.endpoints.ip, tv.sonyPsk);
        if (sony.length > 0) {
          scanned = sony;
          await saveScannedAppsForTv(tv.id, sony);
        }
      }
      setScannedApps(scanned);
    }

    setLoading(false);
    return { tv, scanned, custom };
  }, []);

  useEffect(() => {
    (async () => {
      const { tv, scanned, custom } = await loadData();
      if (directAppArg && tv) {
        const hitScanned = scanned.find(
          (s) => s.packageId === directAppArg || s.name.toLowerCase() === directAppArg.toLowerCase()
        );
        if (hitScanned) {
          try {
            await launchScannedTvApp(hitScanned, tv);
            await showHUD(`Launched ${hitScanned.name} on ${tv.name}`);
            await closeMainWindow();
            return;
          } catch (err) {
            await showToast({
              style: Toast.Style.Failure,
              title: `Failed to launch ${hitScanned.name}`,
              message: err instanceof Error ? err.message : String(err),
            });
            return;
          }
        }

        const target = custom.find((a) => a.id === directAppArg) ?? findAppByNameOrId(directAppArg);
        if (target) {
          try {
            await launchTvApp(target, tv);
            await showHUD(`Launched ${target.name} on ${tv.name}`);
            await closeMainWindow();
          } catch (err) {
            await showToast({
              style: Toast.Style.Failure,
              title: `Failed to launch ${target.name}`,
              message: err instanceof Error ? err.message : String(err),
            });
          }
        }
      }
    })();
  }, [directAppArg, loadData]);

  const handleQuickRescan = useCallback(async () => {
    if (!activeTv || !adbPath) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: `Refreshing apps from ${activeTv.name}…` });
    try {
      const { apps, connectedPort } = await scanInstalledAppsViaAdb(
        adbPath,
        activeTv.endpoints.ip,
        activeTv.endpoints.adbPort
      );
      const updated: UnifiedDeviceRecord = {
        ...activeTv,
        endpoints: { ...activeTv.endpoints, adbPort: connectedPort },
      };
      await upsertPairedTv(updated, false);
      await saveScannedAppsForTv(updated.id, apps);
      setActiveTv(updated);
      setScannedApps(apps);
      toast.style = Toast.Style.Success;
      toast.title = `Refreshed ${apps.length} installed apps`;
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not refresh via ADB";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  }, [activeTv, adbPath]);

  const showScanned = viewFilter === "scanned" || (viewFilter === "auto" && scannedApps.length > 0);
  const showCatalog = viewFilter === "catalog" || (viewFilter === "auto" && scannedApps.length === 0);

  return (
    <Grid
      columns={4}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      isLoading={loading}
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
            const quicklinkUrl = `raycast://extensions/adventures92/android-tv-remote/apps?arguments=${encodeURIComponent(
              JSON.stringify({ appId: app.packageId })
            )}`;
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
                          toast.style = Toast.Style.Failure;
                          toast.title = `Could not launch ${app.name}`;
                          toast.message = err instanceof Error ? err.message : String(err);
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
                        shortcut={Keyboard.Shortcut.Common.Duplicate}
                        target={
                          <ScanTvAppsWizard
                            tv={activeTv}
                            adbPath={adbPath}
                            onScanned={(apps, updated) => {
                              setScannedApps(apps);
                              setActiveTv(updated);
                            }}
                          />
                        }
                      />
                    )}
                    <Action
                      title="Open in Play Store on TV"
                      icon={Icon.Download}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                      onAction={() =>
                        openUrlOrMediaOnTv(`market://details?id=${app.packageId}`, { targetTv: activeTv })
                      }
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
              subtitle="Load Exact Apps & Icons"
              content={{ source: generateScanActionBanner() }}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Scan Installed Apps from TV…"
                    icon={Icon.MagnifyingGlass}
                    target={
                      <ScanTvAppsWizard
                        tv={activeTv}
                        adbPath={adbPath}
                        onScanned={(apps, updated) => {
                          setScannedApps(apps);
                          setActiveTv(updated);
                        }}
                      />
                    }
                  />
                  <Action.Push
                    title="Add Custom App Deep Link…"
                    icon={Icon.Plus}
                    shortcut={Keyboard.Shortcut.Common.New}
                    target={<AddCustomAppForm onSaved={loadData} />}
                  />
                </ActionPanel>
              }
            />
          )}

          {[...CURATED_TV_APPS, ...customApps].map((app) => {
            const isCustom = app.id.startsWith("custom-");
            const quicklinkUrl = `raycast://extensions/adventures92/android-tv-remote/apps?arguments=${encodeURIComponent(
              JSON.stringify({ appId: app.id })
            )}`;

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
                          await launchCommand({ name: "manage-tvs", type: LaunchType.UserInitiated });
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
                          toast.style = Toast.Style.Failure;
                          toast.title = `Could not launch ${app.name}`;
                          toast.message = err instanceof Error ? err.message : String(err);
                        }
                      }}
                    />
                    {activeTv && (
                      <Action.Push
                        title="Scan Installed Apps from TV…"
                        icon={Icon.MagnifyingGlass}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        target={
                          <ScanTvAppsWizard
                            tv={activeTv}
                            adbPath={adbPath}
                            onScanned={(apps, updated) => {
                              setScannedApps(apps);
                              setActiveTv(updated);
                            }}
                          />
                        }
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
                      target={<AddCustomAppForm onSaved={loadData} />}
                    />
                    {isCustom && (
                      <Action
                        title="Delete Custom App"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={{ modifiers: ["ctrl"], key: "x" }}
                        onAction={async () => {
                          await removeCustomApp(app.id);
                          await loadData();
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
