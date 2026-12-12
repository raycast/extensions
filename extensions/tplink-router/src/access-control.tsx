import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { ErrorView, rebootRouter, runChange, useSectionOrder } from "./components";
import {
  blockDevice,
  getAccessControl,
  getBlockedDevices,
  getDeviceIsolation,
  optional,
  setAccessControl,
  setDeviceIsolation,
  unblockDevice,
} from "./lib/api";
import { displayMac, normalizeMac } from "./lib/net";
import { useRouterData, type Page } from "./lib/data";
import { withRouter } from "./lib/session";

async function loadSecurity() {
  return withRouter(async (client) => {
    const [access, blocked, isolation] = await Promise.all([
      getAccessControl(client),
      getBlockedDevices(client),
      optional("iot_security", () => getDeviceIsolation(client)),
    ]);
    return { access, blocked, isolation };
  });
}

function BlockForm({ onSaved }: { onSaved: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ mac: string; name: string }>({
    validation: {
      mac: (value) => (normalizeMac(value) ? undefined : "Enter a MAC address like AA:BB:CC:DD:EE:FF"),
    },
    async onSubmit(values) {
      const done = await runChange("Blocking Device…", "Device Blocked", (client) =>
        blockDevice(client, values.mac, values.name.trim()),
      );
      if (done) {
        onSaved();
        pop();
      }
    },
  });
  return (
    <Form
      navigationTitle="Block Device"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Block Device" icon={Icon.MinusCircle} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Adds the device to the router's blocked list. Blocking only applies while Access Control is on in Block List mode." />
      <Form.TextField title="MAC Address" placeholder="AA:BB:CC:DD:EE:FF" {...itemProps.mac} />
      <Form.TextField title="Name" placeholder="Unknown phone" {...itemProps.name} />
    </Form>
  );
}

const SECTIONS = ["access", "blocked", "isolation"] as const;
type SectionId = (typeof SECTIONS)[number];

export const accessControlPage: Page<Awaited<ReturnType<typeof loadSecurity>>> = {
  key: "access-control",
  load: loadSecurity,
};

export default function AccessControl() {
  const { data, isLoading, error, revalidate } = useRouterData(accessControlPage);
  const sections = useSectionOrder("access-control", SECTIONS);
  const visible = SECTIONS.filter((id) => id !== "isolation" || Boolean(data?.isolation));

  const common = (section: SectionId) => (
    <>
      <ActionPanel.Section>
        <Action.Push
          title="Block Device by MAC Address"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<BlockForm onSaved={revalidate} />}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
        <Action
          title="Reboot Router"
          icon={Icon.RotateClockwise}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={rebootRouter}
        />
      </ActionPanel.Section>
      {sections.actions(section, visible)}
    </>
  );

  if (error && !data) {
    return (
      <List isLoading={isLoading}>
        <ErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }

  const access = data?.access;
  const isolation = data?.isolation;
  const enforcing = access?.enabled && access.mode === "blacklist";

  return (
    <List isLoading={isLoading || sections.isLoading} searchBarPlaceholder="Search blocked devices">
      {sections.render({
        access: access && (
          <List.Section key="access" title="Access Control">
            <List.Item
              title="Access Control"
              subtitle={access.mode === "whitelist" ? "Allow List mode" : "Block List mode"}
              icon={{ source: Icon.Shield, tintColor: access.enabled ? Color.Green : Color.SecondaryText }}
              accessories={[
                ...(access.enabled && access.mode === "whitelist"
                  ? [{ text: "Only allowed devices can connect", icon: Icon.Warning }]
                  : []),
                {
                  tag: {
                    value: access.enabled ? "On" : "Off",
                    color: access.enabled ? Color.Green : Color.SecondaryText,
                  },
                },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title={access.enabled ? "Turn off Access Control" : "Turn on Access Control"}
                    icon={Icon.Switch}
                    shortcut={{ modifiers: ["cmd"], key: "t" }}
                    onAction={async () => {
                      const turningOnAllowList = !access.enabled && access.mode === "whitelist";
                      const done = await runChange(
                        access.enabled ? "Turning Off Access Control…" : "Turning On Access Control…",
                        access.enabled ? "Access Control Turned Off" : "Access Control Turned On",
                        (client) => setAccessControl(client, { enabled: !access.enabled }),
                        turningOnAllowList
                          ? {
                              title: "Turn on Access Control in Allow List mode?",
                              message:
                                "Only devices on the router's allow list can connect. If this Mac isn't on it, you lose access to the router until you fix it from an allowed device.",
                              primary: "Turn On",
                            }
                          : undefined,
                      );
                      if (done) revalidate();
                    }}
                  />
                  <Action
                    title={access.mode === "whitelist" ? "Switch to Block List Mode" : "Switch to Allow List Mode"}
                    icon={Icon.Shuffle}
                    style={access.mode === "whitelist" ? Action.Style.Regular : Action.Style.Destructive}
                    shortcut={{ modifiers: ["cmd"], key: "m" }}
                    onAction={async () => {
                      const toAllow = access.mode !== "whitelist";
                      const done = await runChange(
                        "Switching Mode…",
                        toAllow ? "Allow List Mode On" : "Block List Mode On",
                        (client) => setAccessControl(client, { mode: toAllow ? "whitelist" : "blacklist" }),
                        toAllow
                          ? {
                              title: "Switch to Allow List mode?",
                              message: access.enabled
                                ? "Only devices on the router's allow list can connect. Devices that aren't on it, maybe including this Mac, are cut off immediately."
                                : "When Access Control is on, only devices on the router's allow list can connect. The allow list is edited in the router's web interface.",
                              primary: "Switch",
                            }
                          : undefined,
                      );
                      if (done) revalidate();
                    }}
                  />
                  {common("access")}
                </ActionPanel>
              }
            />
          </List.Section>
        ),
        blocked: (
          <List.Section
            key="blocked"
            title="Blocked Devices"
            subtitle={
              access && !enforcing ? "Not enforced while Access Control is off or in Allow List mode" : undefined
            }
          >
            {(data?.blocked ?? []).map((device) => (
              <List.Item
                key={device.mac}
                title={device.name && device.name !== device.mac ? device.name : displayMac(device.mac)}
                subtitle={device.name && device.name !== device.mac ? displayMac(device.mac) : undefined}
                keywords={[device.mac, displayMac(device.mac)]}
                icon={{ source: Icon.MinusCircle, tintColor: enforcing ? Color.Red : Color.SecondaryText }}
                actions={
                  <ActionPanel>
                    <Action
                      title="Unblock Device"
                      icon={Icon.CheckCircle}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={async () => {
                        const done = await runChange("Unblocking Device…", "Device Unblocked", (client) =>
                          unblockDevice(client, device.mac),
                        );
                        if (done) revalidate();
                      }}
                    />
                    <Action.CopyToClipboard
                      title="Copy MAC Address"
                      content={displayMac(device.mac)}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                    />
                    {common("blocked")}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ),
        isolation: isolation && (
          <List.Section key="isolation" title="Device Isolation">
            <List.Item
              title="Device Isolation"
              subtitle="Isolated devices can reach the internet but not your other devices"
              icon={{ source: Icon.Lock, tintColor: isolation.enabled ? Color.Green : Color.SecondaryText }}
              accessories={[
                {
                  tag: {
                    value: isolation.enabled ? "On" : "Off",
                    color: isolation.enabled ? Color.Green : Color.SecondaryText,
                  },
                },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title={isolation.enabled ? "Turn off Device Isolation" : "Turn on Device Isolation"}
                    icon={Icon.Switch}
                    shortcut={{ modifiers: ["cmd"], key: "t" }}
                    onAction={async () => {
                      const done = await runChange(
                        "Saving Device Isolation…",
                        isolation.enabled ? "Device Isolation Turned Off" : "Device Isolation Turned On",
                        (client) => setDeviceIsolation(client, !isolation.enabled),
                      );
                      if (done) revalidate();
                    }}
                  />
                  {common("isolation")}
                </ActionPanel>
              }
            />
            {isolation.devices.map((device) => (
              <List.Item
                key={device.mac}
                title={device.name || displayMac(device.mac)}
                subtitle={device.type}
                icon={Icon.Lock}
                accessories={[{ text: displayMac(device.mac) }, { tag: device.online ? "Online" : "Offline" }]}
                actions={
                  <ActionPanel>
                    <Action.CopyToClipboard
                      title="Copy MAC Address"
                      content={displayMac(device.mac)}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                    />
                    {common("isolation")}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ),
      })}
    </List>
  );
}
