import { Action, ActionPanel, Clipboard, Detail, Icon, List, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { dataplaneEnabled, loadDataplane, SurgeError } from "./api/surge";
import {
  MIN_TSCLI_VERSION,
  apiReachability,
  compareSemver,
  getStoredActiveTailnet,
  prefs,
  resolveSelfDevice,
  tscliVersion,
  writeProtectionStatus,
} from "./api/tscli";
import { deviceLabel } from "./lib/format";

/**
 * COMPARISON #13 — Run Doctor (🔁 adapted to the tscli/API environment;
 * never claims local-daemon truth — ADR-0004).
 */

interface Check {
  id: string;
  title: string;
  ok: boolean;
  warn?: boolean;
  detail: string;
  hint?: string;
}

async function runChecks(): Promise<Check[]> {
  const checks: Check[] = [];
  const active = await getStoredActiveTailnet();

  // 0) FR-C5 Write Protection (adapter-level guard, no spawn)
  const wp = await writeProtectionStatus();
  checks.push({
    id: "write-protection",
    title: wp.on ? "Write Protection ON (read-only)" : "Write Protection OFF — write calls allowed",
    ok: true,
    warn: !wp.on,
    detail: `Effective state: ${wp.on ? "writes blocked in the adapter before any spawn" : "writes pass the guard"} · source: ${wp.source === "override" ? "runtime toggle (persisted)" : "preference default"}`,
    hint: wp.on
      ? undefined
      : "Turn Write Protection back on from the Toggle Write Protection command when you are done writing.",
  });

  // 1) binary + version
  let version: string | undefined;
  try {
    version = await tscliVersion();
    checks.push({
      id: "binary",
      title: "tscli binary found and runnable",
      ok: true,
      detail: `version probe ok · ${version}`,
    });
    if (compareSemver(version, MIN_TSCLI_VERSION) >= 0) {
      checks.push({
        id: "version",
        title: `Version ${version} ≥ adapter baseline ${MIN_TSCLI_VERSION.major}.${MIN_TSCLI_VERSION.minor}.${MIN_TSCLI_VERSION.patch}`,
        ok: true,
        detail: "JSON field parsing is validated against this baseline.",
      });
    } else {
      checks.push({
        id: "version",
        title: `Version ${version} is older than baseline`,
        ok: false,
        detail: `Expected ≥ ${MIN_TSCLI_VERSION.major}.${MIN_TSCLI_VERSION.minor}.${MIN_TSCLI_VERSION.patch}`,
        hint: "brew upgrade tscli",
      });
    }
  } catch (e: any) {
    checks.push({
      id: "binary",
      title: "tscli binary missing or broken",
      ok: false,
      detail: String(e?.message ?? e),
      hint: e?.hint ?? "brew tap jaxxstorm/tap && brew install tscli — or set tscli Path in extension preferences",
    });
    checks.push(contextCheck(active));
    checks.push(await surgeCheck());
    return checks;
  }

  // 2) credentials + API reachability (read-only)
  try {
    const r = await apiReachability();
    checks.push({
      id: "api",
      title: r.scoped
        ? "API reachable (tailnet-scoped credential)"
        : `API reachable · ${r.tailnets.length} tailnet(s) visible to key`,
      ok: r.tailnets.length > 0,
      warn: r.tailnets.length === 0,
      detail: r.scoped
        ? `Org endpoint not available to this tailnet-scoped key (404); probe succeeded via tailnet-level call. Scope: ${r.tailnets.join(", ")}`
        : r.tailnets.join(", ") || "—",
      hint: r.tailnets.length ? undefined : "Create/fix the API key at https://login.tailscale.com/admin/settings/keys",
    });
  } catch (e: any) {
    checks.push({
      id: "api",
      title: "Tailscale API call failed",
      ok: false,
      detail: String(e?.message ?? e),
      hint: e?.hint ?? "Configure tscli credentials: `tscli config setup` or TAILSCALE_API_KEY / TAILSCALE_TAILNET.",
    });
    checks.push(contextCheck(active));
    checks.push(await surgeCheck());
    return checks;
  }

  // 3) self device resolution (status / my-devices / magicDNS / exit-node context depend on it)
  try {
    const self = await resolveSelfDevice();
    if (self.device) {
      const heuristic = self.source === "fuzzy" || self.source === "exact-name";
      checks.push({
        id: "self",
        title: `Self device resolved: ${deviceLabel(self.device)} (via ${self.source ?? "unknown"})`,
        ok: true,
        warn: heuristic,
        detail: `${self.device.ips.join(", ")} · resolution source: ${self.source}${heuristic ? " — heuristic, verify it is the right machine" : ""} · candidates: ${self.candidates.join(", ")}`,
        hint: heuristic ? "Confirm in My Devices; use “Set as This Machine” there to make it permanent." : undefined,
      });
    } else {
      checks.push({
        id: "self",
        title: "Self device not bound / not matchable",
        ok: false,
        warn: true,
        detail: `Candidates tried: ${self.candidates.join(", ")}. Renamed devices (admin console) and uniform API hostnames break name matching; under Surge the local 100.x address is not in networkInterfaces, so the IP signal is unavailable.`,
        hint: "Open My Devices and choose this machine once (“Set as This Machine”) — the binding is stored for all commands. Alternatively set the selfDeviceName preference.",
      });
    }
  } catch (e: any) {
    checks.push({
      id: "self",
      title: "Self-device check errored",
      ok: false,
      warn: true,
      detail: String(e?.message ?? e),
    });
  }

  checks.push(contextCheck(active));
  checks.push(await surgeCheck());
  return checks;
}

async function surgeCheck(): Promise<Check> {
  if (!dataplaneEnabled()) {
    return {
      id: "surge",
      title: "Surge data-plane: not enabled (optional)",
      ok: true,
      warn: true,
      detail:
        "Check “Enable Surge local data-plane status” in extension preferences to see P2P/relay paths from this machine (read-only). Connect/Disconnect/Toggle-DNS/enable-Exit-Node are not available via the Tailscale API.",
    };
  }
  try {
    const dp = await loadDataplane(true);
    const online = dp.peers.filter((p) => p.online && p.handshakeCompleted);
    const direct = online.filter((p) => p.connectionType === "direct").length;
    return {
      id: "surge",
      title: `Surge data-plane OK (state: ${dp.state})`,
      ok: true,
      warn: dp.derpOnly,
      detail: `Home DERP: ${dp.homeDerpRegionCode ?? dp.homeDerpRegionID ?? "—"} · connected relays: ${dp.derpConnected} · peers: ${dp.peers.length} (${direct}/${online.length} direct)${dp.derpOnly ? " · DERP-ONLY: no P2P established yet" : ""} · netcheck age: ${dp.netcheckLastSuccessAgo ?? "?"}s`,
      hint: dp.derpOnly
        ? "No direct paths yet — try re-running netcheck from Surge or check NAT/UDP on the network."
        : undefined,
    };
  } catch (e: any) {
    const kind = e instanceof SurgeError ? e.kind : "unknown";
    return {
      id: "surge",
      title: `Surge data-plane enabled but unavailable (${kind})`,
      ok: false,
      warn: true,
      detail: String(e?.message ?? e),
      hint:
        e?.hint ??
        "Ensure Surge for macOS is running with CLI/external control enabled; set surgeCliPath if it is not on PATH.",
    };
  }
}

function contextCheck(active: string | undefined): Check {
  const p = prefs();
  const mode = p.tailnetOverride?.trim()
    ? `preference override "${p.tailnetOverride.trim()}"`
    : active
      ? `selected "${active}"`
      : "tscli default (no override)";
  return {
    id: "context",
    title: `Tailnet scope: ${mode}`,
    ok: true,
    warn: !p.tailnetOverride && !active,
    detail:
      "Without an override, calls run without -n and follow your tscli config / TAILSCALE_TAILNET. Switch via the Switch Tailnet command; the extension never rewrites your global tscli profile.",
  };
}

export default function Doctor() {
  const { data, isLoading, error, revalidate } = usePromise(() => runChecks(), []);

  if (error) {
    return (
      <List>
        <List.Section title="Doctor">
          <List.Item
            title="Doctor itself failed"
            subtitle={String(error)}
            icon={Icon.ExclamationMark}
            actions={
              <ActionPanel>
                <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
              </ActionPanel>
            }
          />
        </List.Section>
      </List>
    );
  }

  const checks = data ?? [];
  const failures = checks.filter((c) => !c.ok && !c.warn).length;
  const title = failures ? `${checks.length - failures}/${checks.length} passed` : "All checks passed";

  const diagnostics = () =>
    [
      `tscli-raycast doctor · ${new Date().toISOString()}`,
      ...checks.map(
        (c) =>
          `[${c.ok ? (c.warn ? "WARN" : "OK") : "FAIL"}] ${c.title}\n  ${c.detail}${c.hint ? `\n  hint: ${c.hint}` : ""}`,
      ),
    ].join("\n");

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter checks…">
      <List.Section title={title}>
        {checks.map((c) => (
          <List.Item
            key={c.id}
            title={c.title}
            subtitle={c.detail.split("\n")[0]}
            icon={c.ok ? (c.warn ? Icon.Info : Icon.Checkmark) : Icon.XMarkCircle}
            accessories={c.hint ? [{ text: "fix suggested", icon: Icon.Wrench }] : []}
            keywords={[c.detail, c.hint ?? ""]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Full Detail"
                  icon={Icon.Eye}
                  target={
                    <Detail
                      markdown={`## ${c.title}\n\n${c.detail}\n\n${c.hint ? `**Fix:** ${c.hint}\n\n` : ""}*Doctor check \`${c.id}\`.*`}
                    />
                  }
                />
                <Action
                  title="Copy All Diagnostics"
                  icon={Icon.Clipboard}
                  onAction={async () => {
                    await Clipboard.copy(diagnostics());
                    await showHUD("Diagnostics copied");
                  }}
                />
                <Action title="Run Doctor Again" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
                {c.id === "binary" && (
                  <Action.OpenInBrowser
                    title="Tscli Releases"
                    url="https://github.com/jaxxstorm/tscli/releases"
                    icon={Icon.Globe}
                  />
                )}
                <Action.OpenInBrowser
                  title="Open Admin Console"
                  url={prefs().adminConsoleURL?.trim() || "https://login.tailscale.com/admin/machines"}
                  icon={Icon.Globe}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
