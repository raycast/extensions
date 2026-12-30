import { showError } from "@chrismessina/raycast-kit/toast";
import { logger } from "@chrismessina/raycast-logger";
import { useCallback, useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  environment,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { loadConfig, openHeater } from "./lib/config";
import { discoverHeater } from "./lib/discovery";
import type { FieldResult } from "./lib/doctor";
import { classifyReadError, findHeaterOutcome, probeTcp, validateSettings } from "./lib/doctor";
import { LEVEL_LABEL, MODE_LABEL } from "./lib/dps";
import { HEATER_ERROR_MESSAGE, HeaterError } from "./lib/errors";
import { errorCode } from "./lib/log";
import { convert, formatTemp } from "./lib/temperature";

const log = logger.child("[doctor]");

const SETUP_GUIDE_URL = "https://github.com/raycast/extensions/tree/main/extensions/ballu-heater#readme";
const PORT = 6668;
const PROBE_TIMEOUT_MS = 3000;

const SILENT_HEATER_MESSAGE =
  "The heater is on the network but didn't answer. Most often the Local Key or Protocol Version is wrong (the Local Key changes if you re-pair the heater). Check both, then run Ballu Doctor again.";
const UNREACHABLE_MESSAGE =
  "Couldn't reach the heater at this IP address. Check the IP Address preference and that the heater is on your Wi-Fi.";

const UNRECOGNIZED_MESSAGE =
  "The heater answered, but with a value this extension doesn't recognize. Use Copy Diagnostics and report it.";

type Status = "pending" | "running" | "pass" | "warn" | "fail" | "skipped";

interface Check {
  id: "settings" | "find" | "network" | "key" | "state";
  title: string;
  status: Status;
  /** One line for Copy Diagnostics only. Never holds the key, device ID or IP address. */
  summary: string;
  /**
   * Markdown shown in the detail pane. Never holds the key or device ID. Only the Find Heater check shows an IP
   * address: the one discovery found.
   */
  detail: string;
  /** The address discovery found when it differs from the IP Address preference, for "Copy Found IP Address". */
  foundIp?: string;
  ms?: number;
}

const INITIAL: Check[] = [
  { id: "settings", title: "Settings", status: "pending", summary: "Not started", detail: "Waiting to run." },
  { id: "find", title: "Find Heater", status: "pending", summary: "Not started", detail: "Waiting to run." },
  { id: "network", title: "Network", status: "pending", summary: "Not started", detail: "Waiting to run." },
  { id: "key", title: "Key and Protocol", status: "pending", summary: "Not started", detail: "Waiting to run." },
  { id: "state", title: "Heater State", status: "pending", summary: "Not started", detail: "Waiting to run." },
];

const SKIPPED = { status: "skipped" as const, summary: "Skipped", detail: "Skipped because an earlier check failed." };

const detail = (f: FieldResult) => (f.ok ? f.detail : "");

function icon(status: Status) {
  switch (status) {
    case "running":
      return { source: Icon.CircleProgress };
    case "pass":
      return { source: Icon.CheckCircle, tintColor: Color.Green };
    case "warn":
      return { source: Icon.ExclamationMark, tintColor: Color.Yellow };
    case "fail":
      return { source: Icon.XMarkCircle, tintColor: Color.Red };
    default:
      return { source: Icon.Circle, tintColor: Color.SecondaryText };
  }
}

function diagnostics(checks: Check[], protocolVersion: string): string {
  const lines = [
    "Ballu Doctor",
    `Raycast version: ${environment.raycastVersion}`,
    `Extension: ${environment.extensionName}`,
    `Protocol version: ${protocolVersion}`,
    "",
  ];
  for (const c of checks) {
    const timing = c.ms === undefined ? "" : ` (${c.ms} ms)`;
    lines.push(`${c.title}: ${c.status.toUpperCase()}${timing}`, `  ${c.summary}`);
  }
  return lines.join("\n");
}

export default function Command() {
  const [checks, setChecks] = useState<Check[]>(INITIAL);
  const [running, setRunning] = useState(true);
  const [runId, setRunId] = useState(0);
  const [protocolVersion, setProtocolVersion] = useState("unknown");
  const [showDetail, setShowDetail] = useCachedState<boolean>("show-detail-doctor", true);

  useEffect(() => {
    let canceled = false;
    const update = (id: Check["id"], patch: Partial<Check>) => {
      if (canceled) return;
      setChecks((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    };
    const skipFrom = (ids: Check["id"][]) => ids.forEach((id) => update(id, SKIPPED));

    async function run() {
      setChecks(INITIAL);
      setRunning(true);
      try {
        // 1. Settings
        update("settings", { status: "running", summary: "Checking…", detail: "Checking your preferences." });
        const { device } = loadConfig();
        setProtocolVersion(device.version);
        const settings = validateSettings({ id: device.id, key: device.key, ip: device.ip });
        log.debug("Settings checked", {
          ok: settings.ok,
          id: settings.id.ok,
          key: settings.key.ok,
          ip: settings.ip.ok,
        });
        if (!settings.ok) {
          const problems = [settings.id, settings.key, settings.ip].flatMap((f) => (f.ok ? [] : [f.message]));
          update("settings", {
            status: "fail",
            summary: problems.length === 1 ? "1 setting needs fixing" : `${problems.length} settings need fixing`,
            detail: `## Fix these settings\n\n${problems.map((p) => `- ${p}`).join("\n")}`,
          });
          skipFrom(["find", "network", "key", "state"]);
          return;
        }
        update("settings", {
          status: "pass",
          summary: device.ip ? "All settings look right" : "All settings look right; IP Address not set",
          detail: `## Settings look right\n\n- Device ID: ${detail(settings.id)}\n- Local Key: ${detail(settings.key)}\n- IP Address: ${detail(settings.ip)}`,
        });

        // 2. Find the heater on the network
        update("find", {
          status: "running",
          summary: "Searching…",
          detail: "Searching your network for the heater.",
        });
        const findStarted = performance.now();
        const found = await discoverHeater(device.id);
        const outcome = findHeaterOutcome(found, device.ip);
        const findMs = performance.now() - findStarted;
        log.debug("Find checked", {
          status: outcome.status,
          foundAutomatically: outcome.foundAutomatically,
          matchesSaved: outcome.matchesSaved,
          ms: findMs,
        });
        update("find", {
          status: outcome.status,
          ms: findMs,
          summary: outcome.summary,
          detail: outcome.detail,
          foundIp: outcome.foundIp,
        });
        if (outcome.status === "fail" || !outcome.ip) {
          skipFrom(["network", "key", "state"]);
          return;
        }
        const ip = outcome.ip;

        // 3. Network
        update("network", {
          status: "running",
          summary: "Connecting…",
          detail: "Opening a connection to the heater.",
        });
        const probe = await probeTcp(ip, PORT, PROBE_TIMEOUT_MS);
        log.debug("Network checked", { ok: probe.ok, ms: probe.ms });
        if (!probe.ok) {
          update("network", {
            status: "fail",
            ms: probe.ms,
            summary: "Couldn't reach the heater",
            detail: `## Couldn't reach the heater\n\n${UNREACHABLE_MESSAGE}`,
          });
          skipFrom(["key", "state"]);
          return;
        }
        update("network", {
          status: "pass",
          ms: probe.ms,
          summary: `Reached the heater in ${probe.ms} ms`,
          detail: `## Heater reachable\n\nConnected on port ${PORT} in ${probe.ms} ms.`,
        });

        // 4. Key and protocol
        update("key", { status: "running", summary: "Asking the heater…", detail: "Reading the heater's status." });
        const started = performance.now();
        let result: { state: Awaited<ReturnType<typeof readState>>["state"]; unit: "f" | "c" };
        try {
          result = await readState(ip);
        } catch (e) {
          if (!(e instanceof HeaterError)) throw e;
          log.debug("Key check failed", { code: e.code });
          const ms = performance.now() - started;
          if (classifyReadError(e.code) === "network") {
            update("network", {
              status: "fail",
              ms,
              summary: "Couldn't reach the heater",
              detail: `## Couldn't reach the heater\n\n${HEATER_ERROR_MESSAGE.unreachable}`,
            });
            skipFrom(["key", "state"]);
            return;
          }
          if (classifyReadError(e.code) === "response") {
            update("key", {
              status: "pass",
              ms,
              summary: `Heater answered in ${ms} ms`,
              detail:
                "## Key and protocol work\n\nThe heater answered, so the Local Key and Protocol Version are right.",
            });
            update("state", {
              status: "fail",
              summary: "Unrecognized reply",
              detail: `## Heater state\n\n${UNRECOGNIZED_MESSAGE}`,
            });
            return;
          }
          const message = e.code === "timeout" ? SILENT_HEATER_MESSAGE : HEATER_ERROR_MESSAGE[e.code];
          update("key", {
            status: "fail",
            ms,
            summary: e.code === "timeout" ? "Heater didn't answer" : message,
            detail: `## Key or protocol problem\n\n${message}`,
          });
          skipFrom(["state"]);
          return;
        }
        const keyMs = performance.now() - started;
        update("key", {
          status: "pass",
          ms: keyMs,
          summary: `Heater answered in ${keyMs} ms`,
          detail: `## Key and protocol work\n\nThe heater answered with protocol ${device.version} in ${keyMs} ms.`,
        });

        // 5. Heater state
        const { state, unit } = result;
        const show = (v: number) => formatTemp(convert(v, state.unit, unit), unit);
        const summary = `${state.power ? "On" : "Off"} · ${MODE_LABEL[state.mode]} · target ${show(state.target)} · room ${show(state.room)} · ${state.watts} W`;
        update("state", {
          status: "pass",
          summary,
          detail: [
            "## Heater state",
            "",
            `- Power: ${state.power ? "On" : "Off"}`,
            `- Mode: ${MODE_LABEL[state.mode]}`,
            `- Power level: ${LEVEL_LABEL[state.level]}`,
            `- Target: ${show(state.target)}`,
            `- Room: ${show(state.room)}`,
            `- Wattage: ${state.watts} W`,
          ].join("\n"),
        });
      } catch (e) {
        log.error("Doctor failed unexpectedly", { code: errorCode(e) });
        if (!canceled) {
          await showError(e, { title: "Ballu Doctor Stopped", message: "Something unexpected went wrong." });
        }
      } finally {
        if (!canceled) setRunning(false);
      }
    }

    void run();
    return () => {
      canceled = true;
    };
  }, [runId]);

  const runAgain = useCallback(() => setRunId((n) => n + 1), []);
  const needsPrefs = checks.some((c) => c.status === "fail" && c.id !== "state");

  return (
    <List isLoading={running} isShowingDetail={showDetail} searchBarPlaceholder="Search Checks…">
      {checks.map((check) => {
        const prefs = (
          <Action key="prefs" title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        );
        const again = (
          <Action
            key="again"
            title="Run Again"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={runAgain}
          />
        );
        return (
          <List.Item
            key={check.id}
            icon={icon(check.status)}
            title={check.title}
            detail={<List.Item.Detail markdown={check.detail} />}
            actions={
              <ActionPanel>
                {needsPrefs ? [prefs, again] : [again, prefs]}
                {check.foundIp ? (
                  <Action.CopyToClipboard title="Copy Found IP Address" content={check.foundIp} />
                ) : null}
                <Action
                  title="Copy Diagnostics"
                  icon={Icon.CopyClipboard}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  onAction={async () => {
                    await Clipboard.copy(diagnostics(checks, protocolVersion));
                    await showToast({ style: Toast.Style.Success, title: "Copied Diagnostics" });
                  }}
                />
                <Action
                  title={showDetail ? "Hide Sidebar" : "Show Sidebar"}
                  icon={Icon.AppWindowSidebarRight}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "d" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "d" },
                  }}
                  onAction={() => setShowDetail((v) => !v)}
                />
                <Action.OpenInBrowser title="Open Setup Guide" url={SETUP_GUIDE_URL} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

/** Reads the heater at the address the Find Heater check settled on, so it isn't resolved a second time. */
function readState(ip: string) {
  return openHeater(
    async (heater) => {
      const state = await heater.getState();
      return { state, unit: heater.displayUnit(state) };
    },
    { ip },
  );
}
