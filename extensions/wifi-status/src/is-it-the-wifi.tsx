import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  launchCommand,
  type LaunchProps,
  LaunchType,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AskAi, canAskAi } from "./components/ask-ai";
import { FixAction, SettingsActions } from "./components/fix-actions";
import { ICONS } from "./components/icons";
import { createChartCache, createNumberHold } from "./lib/calm";
import { calmRecommendation, channelChartSvg, channelIntro, nearbySummary } from "./lib/channels";
import { addressesMarkdown, buildAddresses } from "./lib/addresses";
import { getAddresses } from "./lib/collect";
import { fastestDns, onWifi, wifiUnavailable } from "./lib/diagnose";
import { exec } from "./lib/exec";
import {
  activityInput,
  buildMainModel,
  IPV4,
  mbps,
  mdText,
  shortProvider,
  type Item,
  type MainModel,
  vpnCaveat,
} from "./lib/model";
import { writeChart } from "./lib/raycast/charts";
import { factsSvgs, type Fact } from "./lib/visual";
import { scanNearby, type NearbyScan } from "./lib/raycast/nearby";
import { accent, verdictTint } from "./lib/raycast/tone";
import { activityHold, useMonitor } from "./lib/raycast/use-monitor";
import { useSpeedTest, type SpeedState } from "./lib/raycast/use-speed-test";
import { mainReport } from "./lib/report";
import { networkKey } from "./lib/network";
import { domainFromSearch } from "./lib/site";
import {
  copyResultText,
  isGoodGrade,
  resultMarkdown,
  runningMarkdown,
  currentSpeedResult,
  speedActivities,
  speedAiCheck,
} from "./lib/speed-model";
import type { AddressReading, Readings, SpeedResult } from "./lib/types";
import { AddressList, CopyAllAction } from "./views/addresses";
import { CopyAction } from "./components/copy-action";
import Radar from "./views/radar";
import PingTargetForm from "./views/ping-target";
import SwitchDns from "./components/switch-dns";
import { loadPaused, savePaused } from "./lib/raycast/storage";
import { SiteResult } from "./views/site-check";

/** Charts keep their image while nothing changed visibly (calm.ts); one cache per extension process. */
const calmChart = createChartCache(writeChart);
/** The layers' key numbers, held on the Overview images' cadence (list rows and pictures always agree). */
const holdNumbers = createNumberHold();

interface LaunchContext {
  /** The item to select: "overview", "layer-wifi", "speed", "nearby", … */
  select?: string;
  /** Start the speed test right away (the menu bar's Run Speed Test). */
  runSpeedTest?: boolean;
}

const LAYER_IDS = ["layer-wifi", "layer-router", "layer-internet", "layer-dns"] as const;

/** Every item's title, for the search bar's filtering (titles only, like Raycast's own lists). */
const TITLES: Record<string, string> = {
  overview: "Overview",
  "layer-wifi": "Wi-Fi",
  "layer-router": "Router",
  "layer-internet": "Internet",
  "layer-dns": "DNS",
  speed: "Speed",
  nearby: "Nearby Networks",
  "mac-path": "This Mac & Path",
  addresses: "Addresses",
};

const matches = (title: string, search: string) =>
  search
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => title.toLowerCase().includes(w));

export default function Command(props: LaunchProps<{ launchContext?: LaunchContext }>) {
  const launch = props.launchContext;
  const { readings, raw, history, scales, refreshing, refreshAll } = useMonitor();
  // The network the readings are from: a finished speed test shows only while you are still on it.
  const key = raw ? networkKey(raw) : null;
  const speed = useSpeedTest(key);
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<string | undefined>(launch?.select);
  const [nearby, setNearby] = useState<NearbyScan | null>(null);
  const [scanning, setScanning] = useState(false);
  // This Mac's addresses: read when Addresses is selected (and on refresh), never every 2 s.
  const [addresses, setAddresses] = useState<AddressReading | null>(null);
  const [readingAddresses, setReadingAddresses] = useState(false);
  // The monitor's hold: reset with the medians and tones when the network changes.
  const hold = useRef(activityHold());
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    void loadPaused().then((at) => setPaused(at !== null));
  }, []);
  const togglePause = async () => {
    const next = !paused;
    try {
      await savePaused(next);
      setPaused(next);
      await showToast({
        style: Toast.Style.Success,
        title: next ? "Background checks paused" : "Background checks resumed",
        message: next ? "The open view still measures" : undefined,
      });
      // The menu bar shows "Paused" (or measures again) right away, not at its next 2-minute run.
      await launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(() => undefined);
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't change background checks" });
    }
  };

  // Charts are written to disk while building: build once per refresh, not on every render.
  const model = useMemo(
    () =>
      readings
        ? buildMainModel(readings, history, calmChart, {
            scales,
            holdActivities: (list, input) => hold.current.apply(list, input),
            holdNumbers,
          })
        : null,
    [readings, history, scales],
  );
  // The full report: built once per refresh, shared by Copy Full Report and Ask AI on every item.
  const report = useMemo(() => (model && readings ? mainReport(model, raw ?? readings) : ""), [model, raw, readings]);

  const scan = useCallback(async () => {
    setScanning(true);
    try {
      setNearby(await scanNearby());
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't scan nearby networks" });
    } finally {
      setScanning(false);
    }
  }, []);

  // The port the addresses come from: the one that carries the traffic (beneath a VPN tunnel).
  const port = raw?.route.physical ?? raw?.route.interface ?? null;
  const portRef = useRef(port);
  portRef.current = port;
  const readAddresses = useCallback(async () => {
    setReadingAddresses(true);
    try {
      setAddresses(await getAddresses(exec, portRef.current));
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't read this Mac's addresses" });
    } finally {
      setReadingAddresses(false);
    }
  }, []);
  // A new port (Wi-Fi to cable, a VPN) while Addresses is shown: read again, never show the old port's.
  useEffect(() => {
    if (selection === "addresses" && addresses && port && addresses.port !== port) void readAddresses();
  }, [port, selection]);

  useEffect(() => {
    if (launch?.runSpeedTest) void speed.run();
    if (launch?.select === "nearby") void scan();
    if (launch?.select === "addresses") void readAddresses();
  }, []);

  const select = useCallback((id: string) => {
    setSelection(id);
    if (id === "nearby") void scan();
    if (id === "addresses") void readAddresses();
  }, []);
  const onSelectionChange = (id: string | null) => {
    setSelection(id ?? undefined);
    // Nearby networks are scanned when you look at them (the scan takes the radio off its channel briefly).
    if (id === "nearby" && !scanning && (!nearby || Date.now() - nearby.at > 5 * 60_000)) void scan();
    // Addresses are read when you look at them (local commands, about a quarter of a second).
    if (id === "addresses" && id !== selection) void readAddresses();
  };

  const domain = domainFromSearch(search);
  // A website in the search bar shows only its check; otherwise the search filters the item titles.
  const show = (id: string) => !search || (!domain && matches(TITLES[id], search));

  if (!model || !readings) {
    return (
      <List isLoading searchBarPlaceholder="Measuring your connection…">
        <List.EmptyView icon={Icon.Wifi} title="Measuring…" description="Pinging your router and the internet" />
      </List>
    );
  }

  const shared: Shared = {
    model,
    readings,
    raw: raw ?? readings,
    report,
    refreshAll,
    select,
    runSpeedTest: () => {
      setSelection("speed");
      void speed.run();
    },
    paused,
    togglePause: () => void togglePause(),
  };
  const layers = LAYER_IDS.map((id) => model.layers.find((l) => l.id === id)!);
  const anything = Object.keys(TITLES).some(show);

  return (
    <List
      isLoading={refreshing || scanning || speed.busy || readingAddresses}
      isShowingDetail
      filtering={false}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Filter, or type a website to check"
      selectedItemId={selection}
      onSelectionChange={onSelectionChange}
    >
      {domain && (
        <List.Item
          id="check-site"
          title={`Check ${domain}`}
          icon={Icon.Globe}
          detail={
            <List.Item.Detail
              markdown={`## Check ${mdText(domain)}\n\nPress Enter to find out why ${mdText(domain)} might not load on this network while other sites do: its DNS answer from three resolvers, the site's own answer, the connections this Mac holds, the packet size and your public IP.\n\nSent only for the check: lookups of the name at your DNS, Google and Cloudflare; one request to the site and one to apple.com; a ping to 8.8.8.8; your public IP from 1.1.1.1.`}
            />
          }
          actions={
            <ActionPanel>
              <Action.Push title="Check Website" icon={Icon.MagnifyingGlass} target={<SiteResult host={domain} />} />
              <Action.OpenInBrowser title="Open Website" icon={Icon.Globe} url={`https://${domain}`} />
            </ActionPanel>
          }
        />
      )}
      {!anything && !domain && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Nothing matches"
          description="Type a website such as example.com to check why it won't load."
        />
      )}
      <List.Section title="Status">
        {show("overview") && <OverviewItem {...shared} />}
        {layers
          .filter((l) => show(l.id))
          .map((l) => (
            <LayerItem key={l.id} item={l} {...shared} />
          ))}
      </List.Section>
      <List.Section title="Tools">
        {show("speed") && <SpeedItem {...shared} speed={speed} />}
        {show("nearby") && <NearbyItem {...shared} scan={nearby} scanning={scanning} rescan={scan} />}
        {show("mac-path") && <LayerItem item={model.macPath} {...shared} />}
        {show("addresses") && (
          <AddressesItem
            {...shared}
            addresses={addresses}
            reading={readingAddresses}
            refresh={() => {
              refreshAll();
              void readAddresses();
            }}
          />
        )}
      </List.Section>
    </List>
  );
}

interface Shared {
  model: MainModel;
  /** Calm readings (medians, held tones): what the panes show. */
  readings: Readings;
  /** The latest raw sample: for fixes (interfaces, router address) and the report's raw pings. */
  raw: Readings;
  /** The full report (mainReport of model and raw). */
  report: string;
  refreshAll: () => void;
  select: (id: string) => void;
  runSpeedTest: () => void;
  /** Background checks (menu bar, automatic speed test) paused. */
  paused: boolean;
  togglePause: () => void;
}

/** The actions every item shares, after its own fixes: report, AI, speed test, refresh. */
function CommonActions(
  p: Shared & {
    aiCheck?: string;
    question: string;
    speedItem?: boolean;
    /** Addresses uses ⌘⇧C for Copy All: the report goes without a shortcut there. */
    noReportShortcut?: boolean;
  },
) {
  return (
    <>
      <ActionPanel.Section>
        <CopyAction
          title="Copy Full Report"
          icon={Icon.Document}
          content={p.report}
          copied="Copied report"
          shortcut={p.noReportShortcut ? undefined : Keyboard.Shortcut.Common.Copy}
        />
        {p.aiCheck && (
          <Action.CopyToClipboard
            title="Copy Check for AI"
            icon={Icon.Stars}
            shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
            content={p.aiCheck}
          />
        )}
        {canAskAi() && (
          <Action.Push
            title="Ask Raycast AI About This"
            icon={Icon.Stars}
            shortcut={{ modifiers: ["cmd"], key: "j" }}
            target={<AskAi question={p.question} context={p.report} />}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {!p.speedItem && (
          <Action
            title="Run Speed Test"
            icon={Icon.Gauge}
            shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
            onAction={p.runSpeedTest}
          />
        )}
        <Action
          title="Refresh All Checks"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={p.refreshAll}
        />
        {/* One action per state, so each title is a plain Title Case literal. */}
        {p.paused ? (
          <Action title="Resume Background Checks" icon={Icon.Play} onAction={p.togglePause} />
        ) : (
          <Action title="Pause Background Checks" icon={Icon.Pause} onAction={p.togglePause} />
        )}
      </ActionPanel.Section>
    </>
  );
}

function Fixes(p: Shared & { item: Item }) {
  return (
    <>
      {p.item.fixes
        .filter((fix) => fix !== "run-speed-test") // always in the section below (⌘⇧T)
        // On DNS, Compare and Switch DNS is already the first action.
        .filter((fix) => !(fix === "switch-dns-fastest" && p.item.id === "layer-dns" && !fastestDns(p.raw)))
        .map((fix) => (
          <FixAction
            key={fix}
            fix={fix}
            readings={p.raw}
            onChange={p.refreshAll}
            select={p.select}
            runSpeedTest={p.runSpeedTest}
          />
        ))}
      {p.item.links.map((link) => (
        <Action.OpenInBrowser key={link.url} title={link.title} icon={Icon.Link} url={link.url} />
      ))}
    </>
  );
}

/** "Find a Better Spot" (the radar, 4 readings a second) wherever the Wi-Fi signal matters. */
function BetterSpot({ item, readings }: { item: Item; readings: Readings }) {
  if (item.fixes.includes("open-radar") || !(onWifi(readings) || wifiUnavailable(readings))) return null;
  return <Action.Push title="Find a Better Spot" icon={Icon.Compass} target={<Radar />} />;
}

function OverviewItem(p: Shared) {
  const v = p.model.verdict;
  return (
    <List.Item
      id="overview"
      title="Overview"
      subtitle={v.title}
      icon={{ source: Icon.CircleFilled, tintColor: verdictTint(v.tone) }}
      detail={<List.Item.Detail markdown={v.markdown} />}
      actions={
        <ActionPanel title="Overview">
          <ActionPanel.Section>
            <Fixes {...p} item={v} />
            <BetterSpot item={v} readings={p.readings} />
          </ActionPanel.Section>
          <CommonActions
            {...p}
            aiCheck={v.aiCheck}
            question="Why is my connection in this state, and what should I do first?"
          />
        </ActionPanel>
      }
    />
  );
}

function LayerItem(p: Shared & { item: Item }) {
  const { item } = p;
  // Quiet readings (fine for what you do) stay neutral: no accent, no tag.
  const tone = item.quiet ? undefined : item.tone;
  const gateway = p.raw.route.gateway;
  return (
    <List.Item
      id={item.id}
      title={item.title}
      subtitle={item.subtitle}
      icon={{ source: ICONS[item.icon], tintColor: accent(tone) }}
      // Only a reading that limits you gets an accessory: one plain word in the accent, never jargon.
      accessories={item.word && accent(tone) ? [{ tag: { value: item.word, color: accent(tone) } }] : []}
      detail={<List.Item.Detail markdown={item.markdown} />}
      actions={
        <ActionPanel title={item.title}>
          <ActionPanel.Section>
            {item.id === "layer-dns" && (
              <Action.Push title="Compare and Switch DNS" icon={Icon.Switch} target={<SwitchDns />} />
            )}
            <Fixes {...p} item={item} />
            {item.id === "layer-wifi" && <BetterSpot item={item} readings={p.readings} />}
            {item.id === "layer-wifi" && <SettingsActions />}
            {item.id === "layer-internet" && (
              <Action.Push
                title="Change Ping Target"
                icon={Icon.Pencil}
                target={<PingTargetForm onSaved={p.refreshAll} />}
              />
            )}
            {item.id === "layer-router" &&
              gateway &&
              IPV4.test(gateway) &&
              !item.fixes.includes("open-router-admin") && (
                <Action.OpenInBrowser title="Open Router Admin Page" icon={Icon.Globe} url={`http://${gateway}`} />
              )}
            <Action.CopyToClipboard title="Copy Value" content={item.copyValue} icon={Icon.Clipboard} />
          </ActionPanel.Section>
          <CommonActions
            {...p}
            aiCheck={item.aiCheck}
            question={`What does "${item.aiContext}" mean for my connection, and what should I do?`}
          />
        </ActionPanel>
      }
    />
  );
}

const ago = (at: number) => {
  const min = Math.round((Date.now() - at) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
};

const NOT_RUN = `## Not run yet

Press Enter to measure download, upload and bufferbloat (how much delay a busy line adds) with macOS's own networkQuality. A test takes about 20 seconds and can move about 1 to 2 GB of data; the live measurements pause meanwhile.`;

function speedMarkdown(state: SpeedState, result: SpeedResult | null, history: SpeedResult[], readings: Readings) {
  if (state.kind === "starting") return "## Starting speed test…";
  if (state.kind === "running") return runningMarkdown(state.progress, writeChart);
  const note =
    state.kind === "canceled"
      ? state.early
        ? "**Speed test canceled.** No data was used.\n\n"
        : "**Speed test stopped.** Run it again any time.\n\n"
      : state.kind === "error"
        ? `**Speed test failed.** ${mdText(state.message)} Check that you are online, then run it again.\n\n`
        : "";
  if (!result) return `${NOT_RUN}${note ? `\n\n${note.trim()}` : ""}`;
  // The activities from this result and the live ping (the same as the Overview's). The card first, text below.
  const acts = speedActivities(result, activityInput(readings));
  const caveat = vpnCaveat(readings);
  return `${resultMarkdown(result, history, writeChart, acts, ago(result.at), shortProvider(readings.publicIp?.provider))}${note ? `\n\n${note.trim()}` : ""}${caveat ? `\n\n${mdText(caveat.text)}` : ""}`;
}

function SpeedItem(p: Shared & { speed: ReturnType<typeof useSpeedTest> }) {
  const { state, history, busy } = p.speed;
  // A test just finished on this network, else this network's last test (from the monitor), never another network's.
  const result = currentSpeedResult(
    state.kind === "done" ? state.result : null,
    p.raw.lastSpeedTest ?? null,
    networkKey(p.raw),
  );
  const subtitle = busy
    ? "Testing…"
    : result
      ? `${mbps(result.downloadMbps).replace(" Mbps", "")} / ${mbps(result.uploadMbps)}`
      : "Not run yet";
  return (
    <List.Item
      id="speed"
      title="Speed"
      subtitle={subtitle}
      icon={Icon.Gauge}
      // Short enough for the narrow column; when it was measured is in the pane.
      detail={<List.Item.Detail markdown={speedMarkdown(state, result, history, p.readings)} />}
      actions={
        <ActionPanel title="Speed">
          <ActionPanel.Section>
            {busy ? (
              <Action title="Stop Test" icon={Icon.Stop} onAction={p.speed.stop} />
            ) : (
              <Action
                title="Run Speed Test"
                icon={Icon.Gauge}
                shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
                onAction={() => void p.speed.run()}
              />
            )}
            {result && (
              <Action.CopyToClipboard title="Copy Result" icon={Icon.Clipboard} content={copyResultText(result)} />
            )}
          </ActionPanel.Section>
          <CommonActions
            {...p}
            aiCheck={
              result?.grade && !isGoodGrade(result.grade) && result.grade !== "B" ? speedAiCheck(result) : undefined
            }
            question="What does my last speed test mean for calls, gaming, streaming and downloads?"
            speedItem
          />
        </ActionPanel>
      }
    />
  );
}

function NearbyItem(p: Shared & { scan: NearbyScan | null; scanning: boolean; rescan: () => Promise<void> }) {
  const { scan, scanning } = p;
  const report = scan ? calmRecommendation(scan.report) : null;
  const sum = report ? nearbySummary(report) : null;
  const band = report?.current?.band as "2.4" | "5" | "6" | undefined;
  // The facts as a designed card under the chart (no metadata table).
  const facts: Fact[] =
    scan && report?.current
      ? [
          { label: "Your channel", value: `${report.current.channel} (${report.current.band} GHz)` },
          { label: "Overlapping", value: String(report.current.overlapping) },
          { label: "Networks seen", value: String(scan.total) },
          ...(sum?.recommendation && report.recommended
            ? [
                {
                  label: "Clearly freer",
                  value: `${report.recommended.channel} (${report.recommended.overlapping} overlapping)`,
                  focus: true,
                },
              ]
            : []),
          { label: "Scanned", value: ago(scan.at) },
        ]
      : [];
  const factsMd = factsSvgs("Your channel", facts).map(
    (svg, i) =>
      `![${mdText(facts.map((f) => `${f.label} ${f.value}`).join(", "))}](${writeChart(`nearby-facts-${i + 1}`, svg)})`,
  );
  const markdown =
    !scan || !report || !sum
      ? scanning
        ? "## Scanning nearby networks…\n\nThis takes a few seconds; the live measurements pause meanwhile."
        : "## Nearby networks\n\nSelect this item to scan which channels the networks around you use."
      : [
          // The chart first, all text below it.
          band ? `![${band} GHz channels](${writeChart(`channels-${band}`, channelChartSvg(report, band))})` : "",
          ...factsMd,
          `**${sum.sentence}**`,
          `**Status:** ${sum.status} ${channelIntro(scan.total, scan.named)}`,
          sum.recommendation
            ? `**What to do**\n\n1. ${sum.recommendation}\n2. Open the router's admin page and set that channel.`
            : "",
        ]
          .filter(Boolean)
          .join("\n\n");
  const gateway = p.raw.route.gateway;
  return (
    <List.Item
      id="nearby"
      title="Nearby Networks"
      subtitle={sum?.subtitle ?? (scanning ? "Scanning…" : "Not scanned")}
      icon={{ source: Icon.BarChart, tintColor: accent(sum?.recommendation ? "orange" : undefined) }}
      detail={<List.Item.Detail markdown={markdown} />}
      actions={
        <ActionPanel title="Nearby Networks">
          <ActionPanel.Section>
            <Action title="Scan Again" icon={Icon.Repeat} onAction={() => void p.rescan()} />
            {sum?.recommendation && gateway && IPV4.test(gateway) && (
              <Action.OpenInBrowser title="Open Router Admin Page" icon={Icon.Globe} url={`http://${gateway}`} />
            )}
            {onWifi(p.readings) && <Action.Push title="Find a Better Spot" icon={Icon.Compass} target={<Radar />} />}
          </ActionPanel.Section>
          <CommonActions {...p} question="Is my Wi-Fi channel crowded, and should I change it?" />
        </ActionPanel>
      }
    />
  );
}

/** Copies one value with a toast that names it ("Copied local IP"). */
function CopyOne({ title, hud, value }: { title: string; hud: string; value: string | null }) {
  if (!value) return null;
  return <CopyAction title={title} content={value} copied={hud} />;
}

function AddressesItem(p: Shared & { addresses: AddressReading | null; reading: boolean; refresh: () => void }) {
  // The live readings (names, router, public IP) and the addresses read on selection.
  const m = buildAddresses(p.raw, p.addresses);
  const markdown = addressesMarkdown(m, writeChart, p.reading && !p.addresses);
  return (
    <List.Item
      id="addresses"
      title="Addresses"
      subtitle={m.subtitle}
      icon={Icon.List}
      detail={<List.Item.Detail markdown={markdown} />}
      actions={
        <ActionPanel title="Addresses">
          <ActionPanel.Section>
            <Action.Push
              title="Pick an Address to Copy"
              icon={Icon.List}
              target={
                <AddressList
                  model={m}
                  readings={p.raw}
                  onChange={p.refresh}
                  select={p.select}
                  runSpeedTest={p.runSpeedTest}
                />
              }
            />
            <CopyAllAction model={m} />
            <CopyOne title="Copy Wi-Fi Name" hud="Copied Wi-Fi name" value={m.wifiName} />
            <CopyOne title="Copy Local IP" hud="Copied local IP" value={m.localIp} />
            <CopyOne title="Copy Public IP" hud="Copied public IP" value={m.publicIp} />
            {m.nameFix && (
              <FixAction
                fix={m.nameFix}
                readings={p.raw}
                onChange={p.refresh}
                select={p.select}
                runSpeedTest={p.runSpeedTest}
              />
            )}
            <SettingsActions />
          </ActionPanel.Section>
          <CommonActions
            {...p}
            refreshAll={p.refresh}
            question="What do these readings say about my connection?"
            noReportShortcut
          />
        </ActionPanel>
      }
    />
  );
}
