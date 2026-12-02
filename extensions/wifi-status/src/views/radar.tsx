import { Action, ActionPanel, Detail, getPreferenceValues, Icon } from "@raycast/api";
import { execFile } from "node:child_process";
import { useEffect, useRef, useState } from "react";
import { BIN, exec, streamLines } from "../lib/exec";
import { scanNetworks } from "../lib/collect";
import { readNames, SWIFT_BINARY } from "../lib/raycast/helper-app";
import { loadAuthorization, saveAuthorization } from "../lib/raycast/storage";
import { pauseMonitor } from "../lib/raycast/use-monitor";
import { writeChart } from "../lib/raycast/charts";
import { score, SPOKEN, trend, TREND_TEXT, type RadarSample } from "../lib/radar";
import { scoreCard } from "../lib/visual";
import { ensureExecutable } from "../lib/swift";
import { fmtNum, mdText, minus } from "../lib/model";
import { validNoise } from "../lib/thresholds";
import type { NearbyNetwork } from "../lib/types";

const PER_SECOND = 4;
/** Each nearby scan pauses the live measurements under its own owner. */
let radarScans = 0;

export default function Radar() {
  const { speak } = getPreferenceValues<Preferences.IsItTheWifi>();
  const [samples, setSamples] = useState<RadarSample[]>([]);
  const [nearby, setNearby] = useState<NearbyNetwork[] | null>(null);
  const [voice, setVoice] = useState(Boolean(speak));
  const lastSpoken = useRef(0);

  useEffect(() => {
    // One helper process streams 4 readings a second for 10 minutes; no process per sample.
    let child: ReturnType<typeof streamLines> | null = null;
    let stopped = false;
    const start = () => {
      if (stopped) return;
      child = streamLines(SWIFT_BINARY, ["radarStream", "600", String(PER_SECOND)], (line) => {
        try {
          const s = JSON.parse(line) as Partial<RadarSample>;
          setSamples((prev) =>
            prev
              .concat({ t: s.t ?? 0, rssi: s.rssi ?? null, noise: s.noise ?? null, txRate: s.txRate ?? null })
              .slice(-120),
          );
        } catch {
          // Ignore partial lines.
        }
      });
      // The helper stops after 10 minutes: start the next stream while Radar is still open. A helper that
      // can't start (or quits at once) isn't restarted in a loop.
      const startedAt = Date.now();
      child.on("close", () => {
        if (!stopped && Date.now() - startedAt > 5000) setTimeout(start, 500);
      });
    };
    void ensureExecutable(SWIFT_BINARY).then(start);
    return () => {
      stopped = true;
      child?.kill();
    };
  }, []);

  useEffect(() => {
    // Nearby networks: with Location allowed through the helper app (names), else without names.
    let alive = true;
    const load = async () => {
      // A scan takes the radio for a moment: the main command's monitor waits meanwhile.
      const owner = `radar-scan-${++radarScans}`;
      await pauseMonitor(owner, true);
      try {
        const auth = await loadAuthorization();
        const names = auth === "authorized" ? await readNames(true).catch(() => null) : null;
        // Location can be turned off since: keep the stored answer current.
        if (names) await saveAuthorization(names.authorization);
        // Without names (not allowed, or the helper failed): the scan without names.
        const list =
          names?.networks ??
          (await scanNetworks({ exec, swiftBinary: SWIFT_BINARY, internetTarget: "1.1.1.1" }).catch(() => null));
        if (alive && list) setNearby(list);
      } finally {
        void pauseMonitor(owner, false);
      }
    };
    void load();
    const timer = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const last = samples.at(-1);
  const t = trend(samples, PER_SECOND);
  useEffect(() => {
    const phrase = SPOKEN[t];
    if (!voice || !phrase || Date.now() - lastSpoken.current < 3000) return;
    lastSpoken.current = Date.now();
    execFile(BIN.say, [phrase]);
  }, [t, voice]);

  const s = score(last?.rssi ?? null);
  const gauge = writeChart(
    `radar-${s}-${t}-${last?.rssi ?? "none"}`,
    scoreCard(s, last && s !== null ? TREND_TEXT[t] : "Waiting for a reading", [
      { label: "Signal", value: last?.rssi ? minus(`${last.rssi} dBm`) : "–" },
      {
        label: "Noise",
        value: last && validNoise(last.rssi, last.noise) !== null ? minus(`${last.noise} dBm`) : "–",
      },
      { label: "Link rate", value: last?.txRate ? `${fmtNum(last.txRate)} Mbps` : "–" },
    ]),
  );
  const markdown = [
    `![Signal score ${s ?? "not measured"}. ${last && s !== null ? TREND_TEXT[t] : "Waiting for a reading"}. ${last?.rssi ? `Signal ${minus(`${last.rssi} dBm`)}.` : ""}](${gauge})`,
    "Walk around slowly with your Mac. The score updates 4 times a second; stop where it is highest.",
    "### Nearby networks",
    nearby === null
      ? "_Scanning (takes a few seconds)…_"
      : nearby.length === 0
        ? "_No networks found._"
        : "| Network | Signal | Channel |\n|---|---|---|\n" +
          nearby
            .slice(0, 12)
            .map(
              (n) =>
                `| ${n.ssid ? mdText(n.ssid) : "Hidden name"} | ${minus(`${n.rssi} dBm`)} | ${n.channel}${n.band ? ` (${n.band} GHz)` : ""} |`,
            )
            .join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      isLoading={!last}
      markdown={markdown}
      actions={
        <ActionPanel>
          {/* One action per state, so each title is a plain Title Case string (Raycast's lint checks literals). */}
          {voice ? (
            <Action
              title="Mute Voice"
              icon={Icon.SpeakerOff}
              shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
              onAction={() => setVoice(false)}
            />
          ) : (
            <Action
              title="Unmute Voice"
              icon={Icon.SpeakerOn}
              shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
              onAction={() => setVoice(true)}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
