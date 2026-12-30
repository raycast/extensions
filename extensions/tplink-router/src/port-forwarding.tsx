import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { ErrorView, rebootRouter, runChange } from "./components";
import {
  addPortForward,
  deletePortForward,
  getDhcpLeases,
  getIpv4Status,
  getPortForwards,
  soft,
  updatePortForward,
  type PortForward,
} from "./lib/api";
import { isIPv4, normalizePort } from "./lib/net";
import { useRouterData, type Page } from "./lib/data";
import { withRouter } from "./lib/session";

async function loadRules() {
  return withRouter(async (client) => {
    const [rules, leases, ipv4] = await Promise.all([
      getPortForwards(client),
      soft(getDhcpLeases(client)),
      soft(getIpv4Status(client)),
    ]);
    const devices = (leases ?? [])
      .map((lease) => ({ ip: lease.ip, name: lease.name }))
      .sort((a, b) => a.ip.localeCompare(b.ip, undefined, { numeric: true }));
    return { rules, devices, publicIp: ipv4?.wanIp };
  });
}

interface RuleValues {
  name: string;
  ip: string;
  externalPort: string;
  internalPort: string;
  protocol: string;
  enabled: boolean;
  device: string;
}

const OTHER = "other";

function RuleForm({
  existing,
  devices,
  onSaved,
}: {
  existing?: PortForward;
  devices: { ip: string; name: string }[];
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const startsOnKnownDevice = existing ? devices.some((d) => d.ip === existing.ip) : devices.length > 0;
  const { handleSubmit, itemProps, values, setValidationError } = useForm<RuleValues>({
    initialValues: {
      name: existing?.name ?? "",
      device: startsOnKnownDevice ? (existing?.ip ?? devices[0].ip) : OTHER,
      ip: startsOnKnownDevice ? "" : (existing?.ip ?? ""),
      externalPort: existing?.externalPort ?? "",
      internalPort: existing?.internalPort ?? "",
      protocol: existing?.protocol ?? "ALL",
      enabled: existing?.enabled ?? true,
    },
    validation: {
      name: (value) => (value?.trim() ? undefined : "The rule needs a name"),
      externalPort: (value) => (value && normalizePort(value, true) ? undefined : "A port (443) or range (8000-9000)"),
      internalPort: (value) => (value && normalizePort(value, false) ? undefined : "A single port, 1–65535"),
    },
    async onSubmit(form) {
      const ip = form.device === OTHER ? form.ip.trim() : form.device;
      if (!isIPv4(ip)) {
        setValidationError("ip", "Enter the device's IPv4 address");
        return false;
      }
      const rule: PortForward = {
        name: form.name.trim(),
        ip,
        externalPort: form.externalPort,
        internalPort: form.internalPort,
        protocol: form.protocol as PortForward["protocol"],
        enabled: form.enabled,
      };
      const saved = await runChange(
        existing ? "Saving Rule…" : "Adding Rule…",
        existing ? "Rule Saved" : "Rule Added",
        (client) => (existing ? updatePortForward(client, existing.name, rule) : addPortForward(client, rule)),
      );
      if (saved) {
        onSaved();
        pop();
      }
    },
  });

  return (
    <Form
      navigationTitle={existing ? "Edit Port Forwarding Rule" : "New Port Forwarding Rule"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={existing ? "Save Rule" : "Add Rule"} icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Forwards connections from the internet on the external port to a device on your network. It only works if your provider gives you a public IP address." />
      <Form.TextField title="Name" placeholder="Torrent client" {...itemProps.name} />
      {devices.length > 0 && (
        <Form.Dropdown
          title="Device"
          info="Reserve the device's address in DHCP Server so it keeps it."
          {...itemProps.device}
        >
          {devices.map((d) => (
            <Form.Dropdown.Item key={d.ip} title={d.name ? `${d.name} — ${d.ip}` : d.ip} value={d.ip} />
          ))}
          <Form.Dropdown.Item title="Other IP Address…" value={OTHER} />
        </Form.Dropdown>
      )}
      {(devices.length === 0 || values.device === OTHER) && (
        <Form.TextField
          title="Device IP Address"
          placeholder="192.168.0.50"
          info="Reserve this address in DHCP Server so the device keeps it."
          {...itemProps.ip}
        />
      )}
      <Form.TextField title="External Port" placeholder="443 or 8000-9000" {...itemProps.externalPort} />
      <Form.TextField title="Internal Port" placeholder="443" {...itemProps.internalPort} />
      <Form.Dropdown title="Protocol" {...itemProps.protocol}>
        <Form.Dropdown.Item title="TCP and UDP" value="ALL" />
        <Form.Dropdown.Item title="TCP" value="TCP" />
        <Form.Dropdown.Item title="UDP" value="UDP" />
      </Form.Dropdown>
      <Form.Checkbox label="Enabled" {...itemProps.enabled} />
    </Form>
  );
}

export const portForwardingPage: Page<Awaited<ReturnType<typeof loadRules>>> = {
  key: "port-forwarding",
  load: loadRules,
};

export default function PortForwarding() {
  const { data, isLoading, error, revalidate } = useRouterData(portForwardingPage);
  const devices = data?.devices ?? [];

  const newRule = (
    <Action.Push
      title="New Rule"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<RuleForm devices={devices} onSaved={revalidate} />}
    />
  );
  const common = (
    <ActionPanel.Section>
      {newRule}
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
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search rules by name, IP or port">
      {error && !data ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.ArrowRight}
          title={isLoading ? "Loading Rules…" : "No Port Forwarding Rules"}
          description={isLoading ? undefined : "Press ⌘N to forward a port to a device."}
          actions={<ActionPanel>{common}</ActionPanel>}
        />
      )}
      {(data?.rules ?? []).map((rule) => (
        <List.Item
          key={rule.name}
          title={rule.name}
          subtitle={`${rule.externalPort} → ${rule.ip}:${rule.internalPort}`}
          keywords={[rule.ip, rule.externalPort, rule.internalPort]}
          icon={{ source: Icon.ArrowRight, tintColor: rule.enabled ? Color.Green : Color.SecondaryText }}
          accessories={[
            { text: devices.find((d) => d.ip === rule.ip)?.name },
            { tag: rule.protocol === "ALL" ? "TCP/UDP" : rule.protocol },
            ...(rule.enabled ? [] : [{ tag: { value: "Off", color: Color.SecondaryText } }]),
          ]}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action.Push
                  title="Edit Rule"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<RuleForm existing={rule} devices={devices} onSaved={revalidate} />}
                />
                <Action
                  title={rule.enabled ? "Turn off Rule" : "Turn on Rule"}
                  icon={Icon.Switch}
                  shortcut={{ modifiers: ["cmd"], key: "t" }}
                  onAction={async () => {
                    const done = await runChange(
                      "Saving Rule…",
                      rule.enabled ? "Rule Turned Off" : "Rule Turned On",
                      (client) => updatePortForward(client, rule.name, { enabled: !rule.enabled }),
                    );
                    if (done) revalidate();
                  }}
                />
                <Action
                  title="Delete Rule"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    const done = await runChange(
                      "Deleting Rule…",
                      "Rule Deleted",
                      (c) => deletePortForward(c, rule.name),
                      {
                        title: `Delete “${rule.name}”?`,
                        message: `Port ${rule.externalPort} stops forwarding to ${rule.ip}.`,
                        primary: "Delete",
                      },
                    );
                    if (done) revalidate();
                  }}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                {data?.publicIp && (
                  <Action.CopyToClipboard
                    title="Copy Public Address"
                    content={`${data.publicIp}:${rule.externalPort.split("-")[0]}`}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                )}
              </ActionPanel.Section>
              {common}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
