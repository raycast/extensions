import { Action, ActionPanel, Icon, LocalStorage, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { launchRecoveryCommand } from "../components/ErrorList";
import { widgetContextKey } from "../api/tscli";
import { statusIcon } from "../lib/format";
import {
  buildStatusData,
  STATUS_SNAPSHOT_KEY as SNAPSHOT_KEY,
  StatusData,
  StatusSnapshot,
  widgetPullTtlMs,
} from "../lib/widgetSync";

function parseSnapshot(raw?: string): StatusSnapshot | undefined {
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as StatusSnapshot;
    return typeof v?.at === "number" &&
      typeof v?.ctx === "string" &&
      typeof v?.title === "string" &&
      typeof v?.subtitle === "string"
      ? v
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Cadence gate (NFR-1 / refreshInterval): each widget refresh runs in a fresh
 * process, so the adapter's in-memory TTL cache cannot survive platform ticks.
 * The last successful snapshot is persisted to LocalStorage (JSON string, per
 * the `menuSnapshot` convention — `LocalStorage.Value` is primitives only); a
 * wake-up inside the TTL window is served from storage without spawning
 * tscli/surge-cli. The snapshot also carries a context fingerprint (tailnet, self
 * binding, Surge opt-in, cadence): switching any of them invalidates it immediately,
 * so a long TTL can never show the wrong network.
 * A failed fetch is never persisted, so the next tick retries.
 */
async function load(): Promise<StatusSnapshot> {
  const ctx = await widgetContextKey();
  const cached = parseSnapshot(await LocalStorage.getItem<string>(SNAPSHOT_KEY));
  if (cached && cached.ctx === ctx && Date.now() - cached.at < widgetPullTtlMs()) return cached;
  const fresh: StatusSnapshot = { ctx, ...(await buildStatusData()) };
  if (!fresh.errored) await LocalStorage.setItem(SNAPSHOT_KEY, JSON.stringify(fresh));
  return fresh;
}

/**
 * W1 — Tailscale Status widget (🟡, COMPARISON §2): API-side view of this
 * machine. No local-daemon truth (Surge-managed), so it always labels the
 * source and shows LastSeen freshness for honesty (NFR-3). Card actions give
 * the way out of failures (My Devices binding, Doctor).
 * NOTE: must be a sync client component (async widgets trigger the
 * "async Client Component" warning in `ray develop`); useCachedPromise
 * persists the last snapshot across runs. Widget.Status takes no
 * Widget.EmptyState (by API design).
 */
export default function StatusWidget() {
  const { data, isLoading } = useCachedPromise(load, []);
  const s: StatusData = data ?? { title: "Tailscale", subtitle: "resolving…", online: false };

  return (
    <Widget.Status
      isLoading={isLoading}
      title={s.title}
      subtitle={data?.setup ? "tscli not set up — open All Devices for a guided setup" : s.subtitle}
      actions={
        <ActionPanel>
          {data?.setup && (
            <Action
              title="Setup Guide"
              icon={Icon.Wrench}
              onAction={() => launchRecoveryCommand("devices", "Could not open All Devices")}
            />
          )}
          <Action
            title={s.online ? "Online (API)" : "Offline / Last Seen"}
            icon={statusIcon(s.online)}
            onAction={() => launchRecoveryCommand("my-devices", "Could not open My Devices")}
          />
          <Action
            title="Run Doctor"
            icon={Icon.Wrench}
            onAction={() => launchRecoveryCommand("doctor", "Could not run Doctor")}
          />
        </ActionPanel>
      }
    />
  );
}
