import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { dataplaneEnabled, dataplaneSummary, getDataplane } from "../api/surge";
import { backgroundTtlMs, getStoredActiveTailnet, resolveSelfDevice } from "../api/tscli";
import { deviceLabel, deviceStateLabel, primaryIp, relTime, statusIcon } from "../lib/format";

interface StatusData {
  title: string;
  subtitle: string;
  online: boolean;
}

async function load(): Promise<StatusData> {
  try {
    const [{ device }, tailnet, dp] = await Promise.all([
      resolveSelfDevice({ ttlMs: backgroundTtlMs() }),
      getStoredActiveTailnet(),
      dataplaneEnabled() ? getDataplane() : Promise.resolve(null),
    ]);
    // FR-B9: local (Surge) path summary, opt-in only
    const localBit = dp ? (dp.derpOnly ? "local: DERP-only" : dataplaneSummary(dp)) : undefined;
    if (device) {
      const online = device.online;
      const ip = primaryIp(device);
      const bits = [deviceStateLabel(device), ip, tailnet ?? "default", localBit].filter(Boolean);
      const subtitle = bits.join(" · ") + (device.online ? "" : device.lastSeen ? ` · seen ${relTime(device.lastSeen)}` : "");
      return { title: `${deviceLabel(device)}${online ? "" : " · offline"}`, subtitle, online };
    }
    return { title: "Tailscale · not bound", subtitle: "Open My Devices and pick this machine", online: false };
  } catch (e: any) {
    return {
      title: "Tailscale (tscli)",
      subtitle: `⚠️ ${String(e?.message ?? e)
        .split("\n")[0]
        .slice(0, 60)}`,
      online: false,
    };
  }
}

/**
 * W1 — Tailscale Status widget (🟡, COMPARISON §2): API-side view of this
 * machine. No local-daemon truth (Surge-managed), so it always labels the
 * source and shows LastSeen freshness for honesty (NFR-3).
 * NOTE: must be a sync client component (async widgets trigger the
 * "async Client Component" warning in `ray develop`).
 */
export default function StatusWidget() {
  const { data, isLoading } = usePromise(load, []);
  const s: StatusData = data ?? { title: "Tailscale", subtitle: "resolving…", online: false };

  return (
    <Widget.Status
      isLoading={isLoading}
      title={s.title}
      subtitle={s.subtitle}
      actions={
        <ActionPanel>
          <Action
            title={s.online ? "Online (API)" : "Offline / Last Seen"}
            icon={statusIcon(s.online)}
            onAction={() => launchCommand({ name: "my-devices", type: LaunchType.UserInitiated })}
          />
          <Action
            title="Run Doctor"
            icon={Icon.Wrench}
            onAction={() => launchCommand({ name: "doctor", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    />
  );
}
