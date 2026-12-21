import { getPreferenceValues, updateCommandMetadata } from "@raycast/api";
import { getDataplane, dataplaneSummary } from "./api/surge";
import { backgroundTtlMs, getStoredActiveTailnet, resolveSelfDevice } from "./api/tscli";
import { deviceLabel, deviceStateLabel, primaryIp, relTime } from "./lib/format";
import { syncStatusWidgetSnapshot } from "./lib/widgetSync";

/**
 * COMPARISON #7 — Status (🟡 API-side online state with LastSeen honesty, no
 * local-daemon claim — NFR-3). Re-runs on the 1m manifest tick; API is only hit
 * when the `refreshInterval` preference TTL has expired.
 */
export default async function StatusCommand() {
  const p = getPreferenceValues<Preferences.Status>();
  try {
    // manifest re-runs every 1m (platform tick); the pref-driven TTL decides whether
    // this tick actually calls the API (cache hit otherwise) — docs/REQUIREMENTS.md NFR-1
    const [{ device }, tailnet, dp] = await Promise.all([
      resolveSelfDevice({ ttlMs: backgroundTtlMs() }),
      getStoredActiveTailnet(),
      getDataplane(), // FR-B9: null unless opted in (zero probe when off) / degraded
    ]);
    const parts: string[] = [];
    const local = dp
      ? dp.state === "ready"
        ? (dataplaneSummary(dp) ?? "local: ready")
        : `local: ${dp.state}`
      : undefined;
    if (local) parts.push(local);
    if (device) {
      parts.push(deviceStateLabel(device));
      if (p.statusShowHostname !== false) parts.unshift(deviceLabel(device));
      if (p.statusShowIP !== false && primaryIp(device)) parts.push(primaryIp(device) as string);
    } else {
      parts.push("Self device not bound — open My Devices and pick this machine");
    }
    if (p.statusShowTailnetName !== false && tailnet) parts.push(tailnet);
    const stale = device?.online ? "" : device?.lastSeen ? ` · seen ${relTime(device.lastSeen)}` : "";
    // command run = status-widget freshness signal; reuses this tick's already-fetched
    // data, never a second probe round (see lib/widgetSync)
    void syncStatusWidgetSnapshot(device, p.tailnetOverride?.trim() || tailnet || undefined, dp);
    await updateCommandMetadata({ subtitle: `${parts.join(" · ")}${stale}`.slice(0, 90) });
  } catch (e) {
    const msg = e instanceof Error ? e.message.split("\n")[0] : String(e);
    await updateCommandMetadata({ subtitle: `⚠️ ${msg.slice(0, 80)}` });
  }
}
