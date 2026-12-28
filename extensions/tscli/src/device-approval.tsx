import { Action, ActionPanel, Color, Icon, List, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef } from "react";
import { isDeviceApprovalEnabled, listPendingDevices, prefs, readWasStale, setDeviceAuthorized } from "./api/tscli";
import { RichDevice } from "./device-detail";
import { ErrorList } from "./components/ErrorList";
import { writeFlow } from "./components/DeviceListView";
import { failureText } from "./components/DeviceForms";
import { deviceLabel, relTime } from "./lib/format";
import { Device } from "./types";

/**
 * COMPARISON A9 — Device approval queue. When the Admin Console enables Device
 * Approval (`get settings.devicesApprovalOn`), joining devices stay
 * `authorized:false` until approved; this command lists exactly those and
 * approves them through the N2 write channel (Write Protection applies).
 * REJECT IS INTENTIONALLY ABSENT: every row here is already `authorized:false`,
 * so `--approve=false` would be a no-op, and removing a device needs
 * `DELETE /device/{id}`, which tscli does not expose (single-device-delete gap,
 * ADR-0003 — no HTTP workaround). Deny/remove lives in the Admin Console. With
 * approval OFF the queue is normally empty; the empty state says so instead of
 * looking broken. The toggle read is best-effort (scope-gated), so a failure or
 * missing field degrades to "unknown" and never blocks the usable list.
 */

/** Admin console's Device Management settings page (where Device Approval is toggled). */
const DEVICE_MGMT_SETTINGS_URL = "https://console.tailscale.com/admin/settings/device-management";

function approve(d: Device, reload: () => void, onDone?: () => void) {
  return writeFlow({
    title: "Approve device",
    message: `Grant tailnet access to ${deviceLabel(d)}? It becomes a normal member of the tailnet.`,
    icon: Icon.Checkmark,
    run: () => setDeviceAuthorized(d.id, true),
    okTitle: "Device approved",
    okMessage: deviceLabel(d),
    reload: () => {
      reload();
      onDone?.();
    },
  });
}

/**
 * Approve injected into the pushed detail: after success pop() back to the
 * refreshed queue (the approved device leaves it) — `popToRoot` would close the
 * whole window and force a reopen per device.
 */
function ApprovalActions({ d, reload }: { d: Device; reload: () => void }) {
  const navigation = useNavigation();
  return <Action title="Approve Device" icon={Icon.Checkmark} onAction={approve(d, reload, () => navigation.pop())} />;
}

export default function DeviceApproval() {
  // One-shot force flag so the empty-state Refresh bypasses the 15s device cache;
  // cleared inside the loader immediately after being read.
  const forceRefresh = useRef(false);
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const force = forceRefresh.current;
    forceRefresh.current = false;
    const [pending, approvalOn] = await Promise.all([
      listPendingDevices({ force }),
      isDeviceApprovalEnabled().catch(() => undefined),
    ]);
    return { pending, approvalOn };
  }, []);
  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Device Approval" />;

  const { pending, approvalOn } = data ?? { pending: [] as Device[], approvalOn: undefined as boolean | undefined };
  const reload = () => void revalidate();
  // The adminConsoleURL preference conventionally ends in `/machines`
  // (default `https://login.tailscale.com/admin/machines`), so strip it before
  // appending the per-device path.
  const adminBase = (prefs().adminConsoleURL?.trim() || "https://login.tailscale.com/admin")
    .replace(/\/+$/, "")
    .replace(/\/machines$/, "");

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter pending devices…">
      <List.Section title={`Awaiting approval · ${pending.length}`}>
        {pending.map((d) => (
          <List.Item
            key={d.id}
            title={deviceLabel(d)}
            subtitle={[d.os, d.user, d.ipv4, d.lastSeen ? `seen ${relTime(d.lastSeen)}` : undefined]
              .filter(Boolean)
              .join(" · ")}
            icon={{ source: Icon.Hourglass, tintColor: Color.Orange }}
            accessories={[{ text: "pending" }]}
            keywords={[d.name, d.hostname, ...d.ips]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Details"
                  icon={Icon.Eye}
                  target={
                    <RichDevice
                      nodeId={d.id}
                      fallback={d}
                      reload={reload}
                      extraActions={<ApprovalActions d={d} reload={reload} />}
                    />
                  }
                />
                <Action.CopyToClipboard title="Copy Node ID" content={d.id} icon={Icon.Hashtag} />
                {d.ipv4 && <Action.CopyToClipboard title="Copy IPv4" content={d.ipv4} icon={Icon.Network} />}
                <Action.OpenInBrowser
                  title="Open in Admin Console"
                  url={`${adminBase}/machines/${encodeURIComponent(d.id)}`}
                  icon={Icon.Globe}
                />
                <Action title="Approve Device" icon={Icon.Checkmark} onAction={approve(d, reload)} />
              </ActionPanel>
            }
          />
        ))}
        {/* Gated on !isLoading (subnet-routes convention): the "nothing pending /
            state unknown" row must not flash before the first load resolves. */}
        {!isLoading && pending.length === 0 && (
          <List.Item
            title={approvalOn === false ? "Device Approval is turned off" : "No devices awaiting approval"}
            subtitle={
              approvalOn === undefined
                ? "Nothing is awaiting approval. The tailnet's approval setting couldn't be read (state unknown) — approving still works when the credential can manage devices."
                : approvalOn
                  ? "Device Approval is on and every registered device is already authorized."
                  : "New devices join without review, so nothing queues here. Enable approval in the Admin Console settings to use this queue; an unauthorized pre-auth device would still appear."
            }
            icon={approvalOn === false ? Icon.Info : Icon.Checkmark}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Device Management Settings"
                  url={DEVICE_MGMT_SETTINGS_URL}
                  icon={Icon.Globe}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  onAction={async () => {
                    // No open-ended "Refreshing…" toast: `revalidate` flips the List
                    // into its own loading state, and exactly one terminal toast is
                    // shown when the forced (cache-bypassing) re-read settles.
                    forceRefresh.current = true;
                    try {
                      await revalidate();
                      // A resolving revalidate is not proof of a fresh read: the adapter
                      // serves stale cache on transient failure (NFR-1). Only claim
                      // success when the read actually hit the API (menubar's pattern).
                      if (await readWasStale(["list", "devices", "--all"])) {
                        await showToast({
                          style: Toast.Style.Failure,
                          title: "Refresh failed",
                          message: "API unreachable — showing the previously loaded list",
                        });
                      } else {
                        await showToast({ style: Toast.Style.Success, title: "Refreshed" });
                      }
                    } catch (e) {
                      forceRefresh.current = false;
                      // Store `failure-toasts` rule: foreground caught errors go through
                      // showFailureToast (repo convention in the write forms), not a
                      // hand-built Failure toast.
                      await showFailureToast(e, { title: "Refresh failed", message: failureText(e) });
                    }
                  }}
                />
              </ActionPanel>
            }
          />
        )}
      </List.Section>
    </List>
  );
}
