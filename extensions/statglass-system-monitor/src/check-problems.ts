// Runs every minute in the background: writes the history and tells the user when something stays wrong.
import {
  LaunchType,
  LocalStorage,
  environment,
  getPreferenceValues,
  showHUD,
  updateCommandMetadata,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { problems } from "./alerts/problems";
import { type Alert, CONFIRM, type Topic, watch } from "./alerts/watch";
import { when } from "./charts/history";
import { record } from "./core/history";
import { logRow } from "./core/log";
import { notify, run } from "./core/proc";
import { type Target, parseMachines } from "./remote/target";
import { isBackgroundOff, setBackground } from "./store/background";
import { countTraffic, keepTraffic } from "./store/traffic";
import { type BluetoothWatch, watchBluetooth } from "./alerts/bluetooth-watch";
import { readBluetooth } from "./ui/use-bluetooth";
import { WEBSITE_MISSES, watchWebsites } from "./alerts/website-watch";
import { checkWebsite, lastChecks, savedWebsites, writeChecks } from "./store/websites";
import { readJson, writeJson } from "./store/files";
import { type PastAlert, addAlerts, addToLog } from "./store/log-files";
import {
  type Outcome,
  latest,
  readLocal,
  readRemote,
  saveLatest,
  steady,
  WATCH_FILE,
  watchStates,
} from "./store/readings";
import { readPrefs } from "./ui/prefs";

const TOPICS: Topic[] = ["cpu", "memory", "disk", "temperature", "battery", "bluetooth", "machine", "website"];
const BLUETOOTH_FILE = "bluetooth-watch.json";

/** A machine that stays away, or waits for the user, is asked less often. */
const AWAY_MS = 5 * 60_000;
/** The last run may be up to this old for an average since then. */
const MAX_GAP_MS = 150_000;

const isOnline = async () => (await run("/sbin/route", ["-n", "get", "default"], 3000)).stdout.includes("interface:");

export default async function CheckProblems() {
  const byHand = environment.launchType === LaunchType.UserInitiated;
  try {
    await check(byHand);
  } catch (error) {
    // Run by hand, say why. In the background, the next start a minute later tries again.
    if (byHand) await showFailureToast(error, { title: "Could not check for problems" });
    else console.error(error);
  }
}

async function check(byHand: boolean) {
  // Turned off by the user. The launcher still starts it every minute, so it stops here. Running it by hand turns it on.
  if (!byHand && (await isBackgroundOff())) {
    await updateCommandMetadata({ subtitle: "Statglass, background check off" });
    return;
  }
  if (byHand) {
    // The check below still runs; only the launcher's next starts would stop early.
    await setBackground(true).catch((error) =>
      showFailureToast(error, { title: "Could not turn on background check" }),
    );
  }
  const prefs = readPrefs();
  const own = getPreferenceValues<Preferences.CheckProblems>();
  const topics = new Set(TOPICS.filter((t) => own[`alert-${t}`] !== false));
  const states = watchStates();
  const saved = parseMachines(await LocalStorage.getItem<string>("machines"));
  const remotes = own.remote === false ? [] : saved;
  const told: PastAlert[] = [];
  let wrong = 0;

  const judge = (id: string, name: string, outcome: Outcome, confirm: number) => {
    const last = latest(id);
    const snapshot = "snapshot" in outcome ? outcome.snapshot : undefined;
    saveLatest(id, outcome, snapshot && record(last?.history ?? {}, snapshot));
    if (snapshot) {
      addToLog(id, logRow(snapshot));
      countTraffic(id, snapshot);
    }
    // Waiting for an approval is the user's own choice of moment, not an alarm.
    if ("failure" in outcome && outcome.failure.kind === "approval") return void wrong++;
    const found = snapshot
      ? { problems: problems(snapshot, steady(snapshot), prefs.unit, prefs.limits) }
      : { failure: (outcome as { failure: { title: string; advice: string } }).failure };
    if ("failure" in found || found.problems.length) wrong++;
    const r = watch(states[id], { now: Date.now(), name, found, confirm, topics });
    states[id] = r.state;
    told.push(...r.alerts.map((a: Alert) => ({ ...a, at: Date.now(), machine: id })));
  };

  const due = (t: Target) => {
    const last = latest(t.id);
    const resting = !!last?.failure && (states[t.id]?.away || last.failure.kind === "approval");
    return byHand || !resting || Date.now() - last.at >= AWAY_MS;
  };
  const asked = remotes.filter(due);
  const sites = topics.has("website") ? await savedWebsites() : [];
  const siteChecks = Promise.all(sites.map(checkWebsite));
  const [here, ...there] = await Promise.all([
    readLocal("check", 40, MAX_GAP_MS),
    ...asked.map((t) => readRemote(t).then((outcome) => ({ t, outcome }))),
  ]);
  judge("local", "this Mac", here, CONFIRM.local);
  if (topics.has("bluetooth")) {
    // About 0.1 s of CPU. Only this Mac's own devices.
    const b = await readBluetooth();
    if (b.ok) {
      const r = watchBluetooth(readJson<BluetoothWatch>(BLUETOOTH_FILE) ?? {}, b.value);
      writeJson(BLUETOOTH_FILE, r.state);
      told.push(...r.alerts.map((a) => ({ ...a, at: Date.now(), machine: "local" })));
    }
  }
  const failed = there.some(({ outcome }) => "failure" in outcome);
  const online = !failed || (await isOnline());
  for (const { t, outcome } of there) {
    // Without a network nothing can be said about the others.
    if (!online && "failure" in outcome) continue;
    judge(t.id, t.name, outcome, CONFIRM.remote);
  }

  if (sites.length) {
    const r = watchWebsites(lastChecks(), await siteChecks, Date.now());
    writeChecks(r.state);
    told.push(...r.alerts.map((a) => ({ ...a, at: Date.now(), machine: "local" })));
    wrong += Object.values(r.state).filter((x) => (x.misses ?? 0) >= WEBSITE_MISSES).length;
  }

  const known = new Set(["local", ...saved.map((m) => m.id)]);
  writeJson(WATCH_FILE, Object.fromEntries(Object.entries(states).filter(([id]) => known.has(id))));
  keepTraffic(known);
  addAlerts(told);
  const sound = own.sound ? "Glass" : undefined;
  const urgent = [...told].sort((a, b) => Number(b.level === "critical") - Number(a.level === "critical"));
  const single = urgent.length > 3 ? urgent.slice(0, 2) : urgent;
  for (const a of single) await notify(a.title, a.detail, "", sound);
  if (urgent.length > single.length)
    await notify("Statglass", `${urgent.length - single.length} more problems. Open Dashboard to view.`);

  const count = 1 + remotes.length;
  const state = wrong ? (wrong === 1 ? "1 needs attention" : `${wrong} need attention`) : "all clear";
  await updateCommandMetadata({ subtitle: `Statglass, ${state} at ${when(Date.now(), Date.now())}` });
  if (byHand) {
    const where = count === 1 ? "this Mac" : `${count} machines`;
    await showHUD(`Checked ${where}: ${state}`);
  }
}
