import { Action, ActionPanel, Color, Icon, List, Toast, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { isDeviceApprovalEnabled, listPendingDevices, prefs, setDeviceAuthorized } from "./api/tscli";
import { RichDevice } from "./device-detail";
import { ErrorList } from "./components/ErrorList";
import { writeFlow } from "./components/DeviceListView";
import { deviceLabel, relTime } from "./lib/format";
import { Device } from "./types";

/**
 * COMPARISON A9 — Device approval queue. When the Admin Console enables Device
 * Approval (`get settings.devicesApprovalOn`), joining devices stay
 * `authorized:false` until approved; this command lists exactly those and offers
 * Approve / Reject through the N2 write channel (Write Protection applies;
 * Reject is confirm-gated, Approve is reversible and plain). With approval OFF the
 * queue is normally empty — the empty state says so instead of looking broken.
 * Detail reuses RichDevice with Approve/Reject injected as extraActions.
 */

/** Admin console's Device Management settings page (where Device Approval is toggled). */
const DEVICE_MGMT_SETTINGS_URL = "https://console.tailscale.com/admin/settings/device-management";

function approve(d: Device, reload: () => void) {
  return writeFlow({
    title: "Approve device",
    message: `Grant tailnet access to ${deviceLabel(d)}? It becomes a normal member of the tailnet.`,
    icon: Icon.Checkmark,
    run: () => setDeviceAuthorized(d.id, true),
    okTitle: "Device approved",
    okMessage: deviceLabel(d),
    reload,
  });
}

function reject(d: Device, reload: () => void) {
  return writeFlow({
    title: "Reject device",
    message: `Deny tailnet access for ${deviceLabel(d)}? This is the console's "deny": POST device/authorized with authorized:false. The device must authenticate again to be reconsidered.`,
    icon: Icon.XMarkCircle,
    destructive: true,
    confirmLabel: "Reject Device",
    run: () => setDeviceAuthorized(d.id, false),
    okTitle: "Device rejected",
    okMessage: deviceLabel(d),
    reload,
  });
}

function ApprovalActions({ d, reload }: { d: Device; reload: () => void }) {
  return (
    <>
      <Action title="Approve Device" icon={Icon.Checkmark} onAction={approve(d, reload)} />
      <Action
        title="Reject Device"
        icon={Icon.XMarkCircle}
        style={Action.Style.Destructive}
        onAction={reject(d, reload)}
      />
    </>
  );
}

export default function DeviceApproval() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    // The toggle read is decoration, not a dependency: a credential without
    // `feature_settings:read` must still get a working approval queue, so a
    // settings failure degrades to `undefined` ("unknown") instead of rejecting.
    const [pending, approvalOn] = await Promise.all([
      listPendingDevices(),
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
                <Action
                  title="Reject Device"
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  onAction={reject(d, reload)}
                />
              </ActionPanel>
            }
          />
        ))}
        {pending.length === 0 && (
          <List.Item
            title={approvalOn === false ? "Device Approval is turned off" : "No devices awaiting approval"}
            subtitle={
              approvalOn === undefined
                ? "Nothing is awaiting approval. (Couldn't read the tailnet's approval setting — the credential lacks the feature_settings scope; approvals below still work.)"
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
                    await showToast({ style: Toast.Style.Animated, title: "Refreshing…" });
                    reload();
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
