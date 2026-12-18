import { Action, ActionPanel, Form, Toast, popToRoot, showToast } from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  enableDeviceRoutes,
  listDevices,
  listRoutesForDevice,
  setDeviceIPv4,
  setDeviceName,
  setDeviceTags,
} from "../api/tscli";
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
  // Standard failure toast keeps the platform error actions (Copy Error / Report) reachable.
  await showFailureToast(e, { title: "Write failed" });
}
/**
 * Stop a submit with the reason visible: failure toast + `false` sentinel so the caller skips
 * its success-time pop. Pushed forms stay open until explicitly popped (Raycast does not
 * auto-close them), so aborting is simply "do not pop". Pair with `setValidationError` so the
 * offending field shows the same text instead of the failure surfacing only after navigation.
 */
export async function abortSubmit(title: string, message: string): Promise<false> {
  await showToast({ style: Toast.Style.Failure, title, message });
  return false;
}

type DeviceTextValues = { value: string };

/**
 * FR-B6 (N2) text-entry device writes: rename / tags-replace / IPv4 change.
 * Pushed via Action.Push (onAction-returned JSX renders nothing — Raycast gotcha).
 * Write Protection is enforced in the adapter (assertWritable), never here. Input rules run as
 * `useForm` validators, so they surface on the field while editing — before any write is spawned.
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

  const validateValue = (raw: string | undefined): string | undefined => {
    const value = (raw ?? "").trim();
    if (kind === "name") {
      if (!value) return "hostname must not be empty";
      if (/[\s.]/.test(value)) return "hostname should be a single label (no spaces/dots)";
      return undefined;
    }
    if (kind === "tags") {
      for (const t of value.split(/[,\s]+/).filter(Boolean)) {
        if (!/^tag:[a-z0-9][a-z0-9-]*$/.test(t)) return `invalid tag "${t}" — expected tag:name form`;
      }
      return undefined;
    }
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(value)) return "not a valid IPv4 address";
    const octets = value.split(".").map(Number);
    if (octets.some((o) => o > 255)) return "not a valid IPv4 address";
    if (octets[0] !== 100 || (octets[1] & 0xc0) !== 0x40) return "IPv4 must be inside 100.64.0.0/10 (Tailscale CGNAT)";
    return undefined;
  };

  const { handleSubmit, itemProps, setValidationError } = useForm<DeviceTextValues>({
    initialValues: { value: kind === "tags" ? d.tags.join(", ") : "" },
    validation: { value: validateValue },
    onSubmit: async (v) => {
      const value = (v.value ?? "").trim();
      try {
        if (kind === "ip") {
          // Uniqueness needs a live device list, so it cannot run in the sync validator — check it
          // here, before spawning the write, and report it on the field.
          const devices = await listDevices({ force: true });
          if (devices.some((x) => x.id !== d.id && x.ips.includes(value))) {
            const message = `${value} is already assigned to another device`;
            setValidationError("value", message);
            return await abortSubmit("IPv4 in use", message);
          }
        }
        if (kind === "name") {
          await setDeviceName(d.id, value);
          await ok("Device renamed", `${deviceLabel(d)} → ${value}`);
        } else if (kind === "tags") {
          const tags = value.split(/[,\s]+/).filter(Boolean);
          await setDeviceTags(d.id, tags);
          await ok(tags.length ? "Tags replaced" : "Tags cleared", tags.join(", ") || "(none)");
        } else {
          await setDeviceIPv4(d.id, value);
          await ok("Device IPv4 changed", value);
        }
        popToRoot();
        reload?.();
      } catch (e) {
        await fail(e);
        return false; // adapter/plan/scope failure: keep the form open with the toast visible
      }
    },
  });

  return (
    <Form
      navigationTitle={meta.nav}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Apply" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {/* Form.Description is plain text (no markdown) — keep it asterisk-free. */}
      <Form.Description text={`${deviceLabel(d)} — ${meta.help}`} />
      <Form.TextField title={meta.label} placeholder={meta.placeholder} {...itemProps.value} />
    </Form>
  );
}

type RoutesValues = { routes: string[] };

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

  // Raycast unloads a pushed view once its submit promise settles, so the write would lose its host
  // screen mid-flight; keeping the Form `isLoading` until the adapter call settles holds the view open
  // (cleared in `finally`, including on failure, so the form never sticks on the loading state).
  const [submitting, setSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<RoutesValues>({
    initialValues: { routes: [] },
    validation: { routes: (value) => (value?.length ? undefined : "select at least one route") },
    onSubmit: async (v) => {
      const selected = v.routes ?? [];
      setSubmitting(true);
      try {
        await enableDeviceRoutes(d.id, selected);
        await ok("Routes enabled", selected.join(", "));
        popToRoot();
        reload?.();
      } catch (e) {
        await fail(e);
        return false; // keep the form open with the toast visible
      } finally {
        setSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={submitting}
      navigationTitle="Enable Routes"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Enable Selected Routes" onSubmit={handleSubmit} />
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
        <Form.TagPicker title="Advertised routes pending approval" {...itemProps.routes}>
          {pending.map((r) => (
            <Form.TagPicker.Item key={r.prefix} value={r.prefix} title={r.prefix} />
          ))}
        </Form.TagPicker>
      )}
    </Form>
  );
}
