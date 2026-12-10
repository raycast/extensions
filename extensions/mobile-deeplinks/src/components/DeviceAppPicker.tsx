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
import { useForm, usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { PhysicalIosDevice } from "../device-parsers";
import {
  listConnectedPhysicalIosDevices,
  listInstalledIosApps,
  openOnPhysicalIosDevice,
} from "../devices";
import { setSchemeBundleId } from "../storage";
import { looksLikeBundleId } from "../url";

interface ManualBundleFormValues {
  bundleId: string;
}

interface ManualBundleFormProps {
  scheme: string;
  initialBundleId?: string;
  onSubmitBundleId: (bundleId: string) => Promise<boolean>;
}

function ManualBundleIdForm({
  scheme,
  initialBundleId = "",
  onSubmitBundleId,
}: ManualBundleFormProps) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<ManualBundleFormValues>({
    initialValues: {
      bundleId: initialBundleId,
    },
    validation: {
      bundleId: (value) => {
        const trimmed = value?.trim() ?? "";
        if (!looksLikeBundleId(trimmed)) {
          return "Enter a valid bundle identifier such as com.example.app";
        }
      },
    },
    async onSubmit(values) {
      const trimmed = values.bundleId.trim();
      const launched = await onSubmitBundleId(trimmed);
      if (launched) {
        pop();
      }
    },
  });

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
        title="iOS Bundle ID"
        placeholder="com.example.myapp"
        {...itemProps.bundleId}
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
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    initialDevices[0]?.udid ?? "",
  );
  const [searchText, setSearchText] = useState<string>("");

  const { data: discoveredDevices, isLoading: isLoadingDevices } = usePromise(
    async () => listConnectedPhysicalIosDevices(),
    [],
    {
      execute: initialDevices.length === 0,
    },
  );

  const devices = useMemo(
    () =>
      initialDevices.length > 0 ? initialDevices : (discoveredDevices ?? []),
    [discoveredDevices, initialDevices],
  );

  const selectedDevice = useMemo(
    () =>
      devices.find((device) => device.udid === selectedDeviceId) ?? devices[0],
    [devices, selectedDeviceId],
  );

  const selectedDeviceUdid = selectedDevice?.udid ?? "";
  const {
    data: installedApps,
    isLoading: isLoadingApps,
    error: appsError,
  } = usePromise(
    async (udid: string) => listInstalledIosApps(udid, true),
    [selectedDeviceUdid],
    {
      execute: selectedDeviceUdid.length > 0,
      onError: () => {
        // Error state is rendered inline in List.EmptyView
      },
    },
  );

  const apps = useMemo(() => installedApps ?? [], [installedApps]);
  const loadError = appsError
    ? appsError.message || "Could not list installed apps."
    : null;
  const isLoading = isLoadingDevices || isLoadingApps;

  async function selectAndLaunch(bundleId: string): Promise<boolean> {
    if (!selectedDevice) {
      await setSchemeBundleId(scheme, bundleId);
      await showToast({
        style: Toast.Style.Success,
        title: `Saved ${bundleId} for ${scheme}://`,
        message: "Connect an iPhone to launch via devicectl.",
      });
      await onComplete(bundleId);
      pop();
      return true;
    }

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Launching on ${selectedDevice.name}...`,
      message: bundleId,
    });

    try {
      await openOnPhysicalIosDevice(selectedDevice.udid, bundleId, url);
      await setSchemeBundleId(scheme, bundleId);
      toast.hide();
      await onComplete(bundleId, selectedDevice.name);
      await showHUD(`Opened on ${selectedDevice.name} (${bundleId})`);
      pop();
      return true;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `Failed on ${selectedDevice.name}`;
      toast.message =
        error instanceof Error ? error.message : "Could not launch app.";
      return false;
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
                    icon={Icon.Clipboard}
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
                    icon={Icon.Clipboard}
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
