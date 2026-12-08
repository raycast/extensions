import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  Toast,
  showHUD,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { InstalledIosApp, PhysicalIosDevice } from "../device-parsers";
import {
  listConnectedPhysicalIosDevices,
  listInstalledIosApps,
  openOnPhysicalIosDevice,
} from "../devices";
import { setSchemeBundleId } from "../storage";
import { looksLikeBundleId } from "../url";

interface ManualBundleFormProps {
  scheme: string;
  initialBundleId?: string;
  onSubmitBundleId: (bundleId: string) => Promise<void>;
}

function ManualBundleIdForm({
  scheme,
  initialBundleId = "",
  onSubmitBundleId,
}: ManualBundleFormProps) {
  const { pop } = useNavigation();
  const [bundleId, setBundleId] = useState(initialBundleId);
  const [error, setError] = useState<string | undefined>();

  async function handleSubmit(values: { bundleId: string }) {
    const trimmed = values.bundleId.trim();
    if (!looksLikeBundleId(trimmed)) {
      setError("Enter a valid bundle identifier such as com.example.app");
      return;
    }
    setError(undefined);
    await onSubmitBundleId(trimmed);
    pop();
  }

  return (
    <Form
      navigationTitle={`Bundle ID for ${scheme}://`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save and Launch"
            icon={Icon.Mobile}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="bundleId"
        title="iOS Bundle ID"
        placeholder="com.example.myapp"
        value={bundleId}
        error={error}
        onChange={(value) => {
          setBundleId(value);
          if (error) {
            setError(undefined);
          }
        }}
      />
      <Form.Description
        title="Remembered per scheme"
        text={`This bundle identifier will be saved for all ${scheme}:// links.`}
      />
    </Form>
  );
}

export interface DeviceAppPickerProps {
  url: string;
  scheme: string;
  initialDevices: PhysicalIosDevice[];
  rememberedBundleId?: string;
  onComplete: (bundleId: string, deviceName?: string) => Promise<void>;
}

export function DeviceAppPicker({
  url,
  scheme,
  initialDevices,
  rememberedBundleId,
  onComplete,
}: DeviceAppPickerProps) {
  const { pop, push } = useNavigation();
  const [devices, setDevices] = useState<PhysicalIosDevice[]>(initialDevices);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    initialDevices[0]?.udid ?? "",
  );
  const [apps, setApps] = useState<InstalledIosApp[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchText, setSearchText] = useState<string>("");

  const selectedDevice = useMemo(
    () =>
      devices.find((device) => device.udid === selectedDeviceId) ?? devices[0],
    [devices, selectedDeviceId],
  );

  useEffect(() => {
    let cancelled = false;
    async function ensureDevices() {
      if (initialDevices.length > 0) {
        return;
      }
      setIsLoading(true);
      const found = await listConnectedPhysicalIosDevices();
      if (!cancelled) {
        setDevices(found);
        setSelectedDeviceId(found[0]?.udid ?? "");
        if (found.length === 0) {
          setIsLoading(false);
        }
      }
    }
    void ensureDevices();
    return () => {
      cancelled = true;
    };
  }, [initialDevices]);

  useEffect(() => {
    let cancelled = false;
    async function loadApps() {
      if (!selectedDevice) {
        setApps([]);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      setLoadError(null);
      try {
        const installed = await listInstalledIosApps(selectedDevice.udid, true);
        if (!cancelled) {
          setApps(installed);
        }
      } catch (error) {
        if (!cancelled) {
          const message =
            error instanceof Error
              ? error.message
              : "Could not list installed apps.";
          setLoadError(message);
          setApps([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void loadApps();
    return () => {
      cancelled = true;
    };
  }, [selectedDevice]);

  async function selectAndLaunch(bundleId: string) {
    await setSchemeBundleId(scheme, bundleId);

    if (!selectedDevice) {
      await showToast({
        style: Toast.Style.Success,
        title: `Saved ${bundleId} for ${scheme}://`,
        message: "Connect an iPhone to launch via devicectl.",
      });
      await onComplete(bundleId);
      pop();
      return;
    }

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Launching on ${selectedDevice.name}...`,
      message: bundleId,
    });

    try {
      await openOnPhysicalIosDevice(selectedDevice.udid, bundleId, url);
      toast.hide();
      await onComplete(bundleId, selectedDevice.name);
      await showHUD(`Opened on ${selectedDevice.name} (${bundleId})`);
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `Failed on ${selectedDevice.name}`;
      toast.message =
        error instanceof Error ? error.message : "Could not launch app.";
    }
  }

  const normalizedQuery = searchText.trim().toLowerCase();
  const filteredApps = useMemo(() => {
    if (!normalizedQuery) {
      return apps;
    }
    return apps.filter(
      (app) =>
        app.name.toLowerCase().includes(normalizedQuery) ||
        app.bundleIdentifier.toLowerCase().includes(normalizedQuery),
    );
  }, [apps, normalizedQuery]);

  const devApps = useMemo(
    () => filteredApps.filter((app) => app.builtByDeveloper),
    [filteredApps],
  );
  const otherApps = useMemo(
    () => filteredApps.filter((app) => !app.builtByDeveloper),
    [filteredApps],
  );

  const customTypedBundleId = looksLikeBundleId(searchText)
    ? searchText.trim()
    : null;

  function openManualForm() {
    push(
      <ManualBundleIdForm
        scheme={scheme}
        initialBundleId={customTypedBundleId ?? rememberedBundleId ?? ""}
        onSubmitBundleId={selectAndLaunch}
      />,
    );
  }

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      navigationTitle={`iPhone App for ${scheme}://`}
      searchBarPlaceholder="Filter installed apps or type a bundle ID (com.example.app)..."
      searchBarAccessory={
        devices.length > 1 ? (
          <List.Dropdown
            tooltip="Select Physical iPhone"
            value={selectedDevice?.udid ?? ""}
            onChange={setSelectedDeviceId}
          >
            {devices.map((device) => (
              <List.Dropdown.Item
                key={device.udid}
                value={device.udid}
                title={device.name}
              />
            ))}
          </List.Dropdown>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action
            title="Enter Custom Bundle ID…"
            icon={Icon.Pencil}
            onAction={openManualForm}
          />
        </ActionPanel>
      }
    >
      {customTypedBundleId && (
        <List.Section title="Custom Bundle ID">
          <List.Item
            key={`custom:${customTypedBundleId}`}
            title={customTypedBundleId}
            subtitle={`Save for ${scheme}:// and launch`}
            icon={{ source: Icon.Terminal, tintColor: Color.Blue }}
            actions={
              <ActionPanel>
                <Action
                  title="Use Custom Bundle ID and Launch"
                  icon={Icon.Mobile}
                  onAction={() => selectAndLaunch(customTypedBundleId)}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {devApps.length > 0 && (
        <List.Section title="Developer Apps" subtitle={`${devApps.length}`}>
          {devApps.map((app) => (
            <List.Item
              key={app.bundleIdentifier}
              title={app.name}
              subtitle={app.bundleIdentifier}
              icon={{ source: Icon.Hammer, tintColor: Color.Purple }}
              accessories={[
                ...(rememberedBundleId === app.bundleIdentifier
                  ? [{ tag: { value: "Saved", color: Color.Green } }]
                  : []),
                ...(app.version ? [{ text: `v${app.version}` }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Launch and Remember App"
                    icon={Icon.Mobile}
                    onAction={() => selectAndLaunch(app.bundleIdentifier)}
                  />
                  <Action
                    title="Enter Custom Bundle ID…"
                    icon={Icon.Pencil}
                    onAction={openManualForm}
                  />
                  <Action.CopyToClipboard
                    title="Copy Bundle ID"
                    content={app.bundleIdentifier}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {otherApps.length > 0 && (
        <List.Section
          title="Other Installed Apps"
          subtitle={`${otherApps.length}`}
        >
          {otherApps.map((app) => (
            <List.Item
              key={app.bundleIdentifier}
              title={app.name}
              subtitle={app.bundleIdentifier}
              icon={{ source: Icon.AppWindow, tintColor: Color.SecondaryText }}
              accessories={[
                ...(rememberedBundleId === app.bundleIdentifier
                  ? [{ tag: { value: "Saved", color: Color.Green } }]
                  : []),
                ...(app.version ? [{ text: `v${app.version}` }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Launch and Remember App"
                    icon={Icon.Mobile}
                    onAction={() => selectAndLaunch(app.bundleIdentifier)}
                  />
                  <Action
                    title="Enter Custom Bundle ID…"
                    icon={Icon.Pencil}
                    onAction={openManualForm}
                  />
                  <Action.CopyToClipboard
                    title="Copy Bundle ID"
                    content={app.bundleIdentifier}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {!isLoading &&
        devApps.length === 0 &&
        otherApps.length === 0 &&
        !customTypedBundleId && (
          <List.EmptyView
            icon={Icon.Mobile}
            title={
              !selectedDevice
                ? "No connected physical iPhone found"
                : loadError
                  ? "Could not list apps on iPhone"
                  : "No matching apps found"
            }
            description={
              !selectedDevice
                ? "Connect and unlock a paired iPhone, or type a bundle ID (e.g. com.example.app) in the search bar."
                : loadError
                  ? `${loadError} You can still type a bundle ID manually.`
                  : "Type a different filter or enter a custom bundle ID directly."
            }
            actions={
              <ActionPanel>
                <Action
                  title="Enter Custom Bundle ID…"
                  icon={Icon.Pencil}
                  onAction={openManualForm}
                />
              </ActionPanel>
            }
          />
        )}
    </List>
  );
}
