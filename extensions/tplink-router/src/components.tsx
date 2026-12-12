import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Form,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm, useLocalStorage } from "@raycast/utils";
import { useMemo, type ReactNode } from "react";
import { addReservation, getStatus, reboot, updateReservation, type Reservation } from "./lib/api";
import type { RouterClient } from "./lib/client";
import { errorMessage, isInternetOnline } from "./lib/format";
import { isIPv4, normalizeMac } from "./lib/net";
import { CERTIFICATE_CHANGED, forgetCertificate } from "./lib/http";
import { forgetSession, routerAddress, withRouter } from "./lib/session";

export function ErrorView({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning, tintColor: Color.Red }}
      title="Couldn't Load From the Router"
      description={error.message}
      actions={
        <ActionPanel>
          {error.message.startsWith(CERTIFICATE_CHANGED) && (
            <Action
              title="Trust New Certificate"
              icon={Icon.Lock}
              style={Action.Style.Destructive}
              onAction={async () => {
                const trust = await confirmAlert({
                  title: "Trust the Router's New Certificate?",
                  message:
                    "Only if you reset, replaced or re-keyed the router. Otherwise someone may be impersonating it to read your password.",
                  primaryAction: { title: "Trust", style: Alert.ActionStyle.Destructive },
                });
                if (!trust) return;
                forgetCertificate(new URL(routerAddress()).host);
                onRetry();
              }}
            />
          )}
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <Action.OpenInBrowser
            title="Open Web Interface"
            url={routerAddress()}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        </ActionPanel>
      }
    />
  );
}

export interface Confirmation {
  title: string;
  message?: string;
  primary: string;
  destructive?: boolean;
}

/**
 * Runs one change on the router with a progress toast. Returns true only when the router confirmed it.
 * With `confirm`, nothing is sent unless the user agrees.
 */
export async function runChange(
  progress: string,
  success: string,
  work: (client: RouterClient) => Promise<unknown>,
  confirm?: Confirmation,
): Promise<boolean> {
  if (confirm) {
    const agreed = await confirmAlert({
      title: confirm.title,
      message: confirm.message,
      primaryAction: {
        title: confirm.primary,
        style: confirm.destructive === false ? Alert.ActionStyle.Default : Alert.ActionStyle.Destructive,
      },
    });
    if (!agreed) return false;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: progress });
  try {
    const result = await withRouter(work);
    toast.style = Toast.Style.Success;
    toast.title = success;
    // A work function can return a message for the toast, e.g. a new WPS PIN or where a file was saved.
    if (typeof result === "string" && result) toast.message = result;
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = progress.replace(/…$/, "") + " Failed";
    toast.message = errorMessage(error);
    return false;
  }
}

interface ReservationValues {
  mac: string;
  ip: string;
  name: string;
  enabled: boolean;
}

/** Add or edit a DHCP address reservation. */
export function ReservationForm({
  existing,
  initial,
  onSaved,
}: {
  existing?: Reservation;
  initial?: Partial<ReservationValues>;
  onSaved?: () => void;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<ReservationValues>({
    initialValues: {
      mac: existing?.mac ?? initial?.mac ?? "",
      ip: existing?.ip ?? initial?.ip ?? "",
      name: existing?.name ?? initial?.name ?? "",
      enabled: existing?.enabled ?? initial?.enabled ?? true,
    },
    validation: {
      mac: (value) => (normalizeMac(value) ? undefined : "Enter a MAC address like AA:BB:CC:DD:EE:FF"),
      ip: (value) => (isIPv4(value) ? undefined : "Enter an IPv4 address like 192.168.0.50"),
    },
    async onSubmit(values) {
      const saved = await runChange(
        existing ? "Saving Reservation…" : "Adding Reservation…",
        existing ? "Reservation Saved" : "Reservation Added",
        (client) =>
          existing
            ? updateReservation(client, existing.mac, values)
            : addReservation(client, { mac: values.mac, ip: values.ip, name: values.name, enabled: values.enabled }),
      );
      if (saved) {
        onSaved?.();
        pop();
      }
    },
  });

  return (
    <Form
      navigationTitle={existing ? "Edit Reservation" : "New Reservation"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={existing ? "Save Reservation" : "Add Reservation"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="The router always gives this device the same IP address. The device picks it up the next time it reconnects." />
      <Form.TextField title="MAC Address" placeholder="AA:BB:CC:DD:EE:FF" {...itemProps.mac} />
      <Form.TextField title="IP Address" placeholder="192.168.0.50" {...itemProps.ip} />
      <Form.TextField title="Name" placeholder="Living Room TV" {...itemProps.name} />
      <Form.Checkbox label="Enabled" {...itemProps.enabled} />
    </Form>
  );
}

/** Reboots the router, asking first unless the user turned that off in the preferences. */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * After a restart, checks every few seconds until the router answers again and reports the internet state.
 * `report` shows the outcome: a HUD from the Reboot Router command, a toast inside views.
 */
export async function waitUntilBack(report?: (message: string, ok: boolean) => Promise<unknown>) {
  await forgetSession();
  const toast = report
    ? undefined
    : await showToast({ style: Toast.Style.Animated, title: "Waiting for the Router to Restart…" });
  const done = (message: string, ok: boolean) =>
    report
      ? report(message, ok)
      : Object.assign(toast!, { style: ok ? Toast.Style.Success : Toast.Style.Failure, title: message });
  await sleep(20000);
  const deadline = Date.now() + 4 * 60 * 1000;
  let reached = false;
  while (Date.now() < deadline) {
    try {
      const status = await withRouter(getStatus);
      reached = true;
      if (isInternetOnline(status.internetStatus) ?? Boolean(status.wanIp))
        return done("Router is back — internet is online", true);
      // The router is up but the provider connection may take a little longer.
    } catch {
      // Still restarting.
    }
    await sleep(5000);
  }
  return done(
    reached ? "Router is back, but the internet is still offline" : "The router didn't answer within 4 minutes",
    false,
  );
}

export async function rebootRouter(): Promise<boolean> {
  const { confirmReboot } = getPreferenceValues<Preferences>();
  const done = await runChange(
    "Rebooting Router…",
    "Router Is Rebooting",
    async (client) => {
      await reboot(client);
      await forgetSession();
    },
    confirmReboot
      ? {
          title: "Reboot the router?",
          message:
            "Internet and Wi-Fi drop for about a minute while it restarts. You can turn this question off in the extension preferences (Ask Before Rebooting).",
          primary: "Reboot",
        }
      : undefined,
  );
  if (done) void waitUntilBack();
  return done;
}

/**
 * Keeps the order of a view's sections, saved per view. Sections the router doesn't have are skipped
 * when moving, so one press always moves a section past a visible neighbour.
 */
export function useSectionOrder<T extends string>(view: string, defaults: readonly T[]) {
  const { value, setValue, isLoading } = useLocalStorage<string[]>(`section-order-${view}`, [...defaults]);
  const order = useMemo(() => {
    const saved = (value ?? []).filter((id): id is T => (defaults as readonly string[]).includes(id));
    return [...saved, ...defaults.filter((id) => !saved.includes(id))];
  }, [value, defaults]);

  function render(sections: Partial<Record<T, ReactNode>>) {
    return order.map((id) => sections[id] ?? null);
  }

  function actions(id: T, visible: readonly T[]) {
    const shown = order.filter((s) => visible.includes(s));
    const index = shown.indexOf(id);
    const move = (delta: -1 | 1) => {
      const other = shown[index + delta];
      if (!other) return;
      const next = [...order];
      const a = next.indexOf(id);
      const b = next.indexOf(other);
      [next[a], next[b]] = [next[b], next[a]];
      void setValue(next);
    };
    return (
      <ActionPanel.Section title="Section">
        {index > 0 && (
          <Action
            title="Move Section up"
            icon={Icon.ArrowUp}
            shortcut={Keyboard.Shortcut.Common.MoveUp}
            onAction={() => move(-1)}
          />
        )}
        {index >= 0 && index < shown.length - 1 && (
          <Action
            title="Move Section Down"
            icon={Icon.ArrowDown}
            shortcut={Keyboard.Shortcut.Common.MoveDown}
            onAction={() => move(1)}
          />
        )}
      </ActionPanel.Section>
    );
  }

  return { order, render, actions, isLoading };
}

/** Accessory that marks a row as opening its own page. */
export const opensPage = { icon: Icon.ChevronRight, tooltip: "Press ↩ to open" };
