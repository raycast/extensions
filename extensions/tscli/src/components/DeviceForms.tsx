import { Action, ActionPanel, Form, Toast, popToRoot, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { enableDeviceRoutes, listDevices, listRoutesForDevice, setDeviceIPv4, setDeviceName, setDeviceTags } from "../api/tscli";
import { deviceLabel } from "../lib/format";
import { Device } from "../types";

/** First lines of an error (TscliError.message already carries cause+hint context). */
export function failureText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.split("\n").filter(Boolean).slice(0, 2).join(" — ").slice(0, 260);
}

async function ok(title: string, detail?: string): Promise<void> {
  await showToast({ style: Toast.Style.Success, title, message: detail });
}
async function fail(e: unknown): Promise<void> {
  await showToast({ style: Toast.Style.Failure, title: "Write failed", message: failureText(e) });
}

/**
 * FR-B6 (N2) text-entry device writes: rename / tags-replace / IPv4 change.
 * Pushed via Action.Push (onAction-returned JSX renders nothing — Raycast gotcha).
 * Write Protection is enforced in the adapter (assertWritable), never here.
 */
export function DeviceTextForm(props: { d: Device; kind: "name" | "tags" | "ip"; reload?: () => void }) {
  const { d, kind, reload } = props;
  const meta = {
    name: {
      nav: "Rename",
      label: "New hostname",
      placeholder: "e.g. mac-mini-2",
      help: "Renames the device in the tailnet. Use a single label (no spaces or dots).",
    },
    tags: {
      nav: "Tags",
      label: "Tags (comma/space separated)",
      placeholder: "tag:web, tag:prod",
      help: "**Replaces the entire tag set** (pre-filled with the device's current tags). Empty input clears all tags. Tags grant ACL access: wrong tags can lock the device out of routes/services.",
    },
    ip: {
      nav: "IPv4",
      label: "New IPv4",
      placeholder: "100.64.x.x",
      help: "Assigns a new Tailscale IPv4. Must sit in 100.64.0.0/10 and not be used by another device (checked client-side; the API re-validates).",
    },
  }[kind];

  return (
    <Form
      navigationTitle={meta.nav}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Apply"
            onSubmit={async (v: { value: string }) => {
              const value = (v.value ?? "").trim();
              try {
                if (kind === "name") {
                  if (!value) throw new Error("hostname must not be empty");
                  if (/[\s.]/.test(value)) throw new Error("hostname should be a single label (no spaces/dots)");
                  await setDeviceName(d.id, value);
                  await ok("Device renamed", `${deviceLabel(d)} → ${value}`);
                } else if (kind === "tags") {
                  const tags = value ? value.split(/[,\s]+/).filter(Boolean) : [];
                  for (const t of tags) {
                    if (!/^tag:[a-z0-9][a-z0-9-]*$/.test(t)) throw new Error(`invalid tag "${t}" — expected tag:name form`);
                  }
                  await setDeviceTags(d.id, tags);
                  await ok(tags.length ? "Tags replaced" : "Tags cleared", tags.join(", ") || "(none)");
                } else {
                  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(value)) throw new Error("not a valid IPv4 address");
                  const octets = value.split(".").map(Number);
                  if (octets.some((o) => o > 255)) throw new Error("not a valid IPv4 address");
                  if (octets[0] !== 100 || (octets[1] & 0xc0) !== 0x40)
                    throw new Error("IPv4 must be inside 100.64.0.0/10 (Tailscale CGNAT)");
                  const devices = await listDevices({ force: true });
                  if (devices.some((x) => x.id !== d.id && x.ips.includes(value)))
                    throw new Error(`${value} is already assigned to another device`);
                  await setDeviceIPv4(d.id, value);
                  await ok("Device IPv4 changed", value);
                }
                popToRoot();
                reload?.();
              } catch (e) {
                await fail(e);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text={`**${deviceLabel(d)}** · ${meta.nav}\n\n${meta.help}`} />
      <Form.TextField
        id="value"
        title={meta.label}
        placeholder={meta.placeholder}
        defaultValue={kind === "tags" ? d.tags.join(", ") : undefined}
      />
    </Form>
  );
}

/**
 * FR-B6 (N2) route approval: multi-select the device's advertised-but-not-yet-enabled
 * routes (`set device routes --route …`). Revocation is all-or-nothing in tscli 0.12
 * and lives on the row as a confirmAlert action (disableAllDeviceRoutes).
 */
export function RoutesEnableForm(props: { d: Device; reload?: () => void }) {
  const { d, reload } = props;
  const { data, isLoading } = usePromise(() => listRoutesForDevice(d.id), []);
  const routes = data ?? [];
  const pending = routes.filter((r) => !r.enabled);

  return (
    <Form
      navigationTitle="Enable Routes"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Enable Selected Routes"
            onSubmit={async (v: { routes: string[] }) => {
              try {
                if (!v.routes?.length) throw new Error("select at least one route");
                await enableDeviceRoutes(d.id, v.routes);
                await ok("Routes enabled", v.routes.join(", "));
                popToRoot();
                reload?.();
              } catch (e) {
                await fail(e);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={
          isLoading
            ? `Loading advertised routes for **${deviceLabel(d)}**…`
            : `**${deviceLabel(d)}** · routes: ${routes.length} advertised · ${routes.length - pending.length} enabled · ${pending.length} pending approval${pending.length === 0 ? "\n\nNothing to approve — every advertised route is already enabled." : ""}`
        }
      />
      {pending.length > 0 && (
        <Form.TagPicker id="routes" title="Advertised routes pending approval">
          {pending.map((r) => (
            <Form.TagPicker.Item key={r.prefix} value={r.prefix} title={r.prefix} />
          ))}
        </Form.TagPicker>
      )}
    </Form>
  );
}
