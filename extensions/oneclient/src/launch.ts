import { Alert, confirmAlert, getPreferenceValues, open, showHUD, showToast, Toast } from "@raycast/api";
import { executeSQL, showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { getAccounts } from "./accounts";
import { cluster, isUnusable, oneclient, runCli } from "./cli";
import { getRunning, getStages, kill } from "./games";
import { Instance } from "./instances";
import { getContent, hashes } from "./packages";
import { databasePath } from "./paths";
import { Account } from "./redact";

const run = promisify(execFile);

interface Options {
  update?: boolean;
  account?: Account;
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
}

class Cancelled extends Error {}

function orCancel<T>(work: Promise<T>, signal?: AbortSignal) {
  if (!signal) return work;
  const cancelled = new Promise<never>((_, reject) => {
    if (signal.aborted) reject(new Cancelled());
    signal.addEventListener("abort", () => reject(new Cancelled()), { once: true });
  });
  return Promise.race([work, cancelled]);
}

async function updateMods(instance: Instance, say: (status: string) => void) {
  say("Checking for updates");
  await cluster(instance, "package", "outdated", "--check");
  const old = (await getContent([instance])).filter((c) => c.enabled && c.update);
  if (!old.length) return;
  say(old.length === 1 ? `Updating ${old[0].name}` : `Updating ${old.length} mods and packs`);
  await cluster(instance, "package", "update", ...hashes(old));
}

const findGame = async ({ id }: Instance) => (await getRunning()).find((game) => game.id === id);

async function killStarted(instance: Instance) {
  for (let i = 0; i < 10; i++) {
    const game = await findGame(instance);
    if (game) return kill(game);
    await setTimeout(300);
  }
}

async function appIsOpen() {
  try {
    if (process.platform !== "win32") return !!(await run("/usr/bin/pgrep", ["-x", "oneclient_app"])).stdout;
    return (await run("tasklist", ["/FI", "IMAGENAME eq oneclient_app.exe"])).stdout.includes("oneclient_app");
  } catch {
    return false;
  }
}

async function closeApp() {
  await oneclient("quit");
  for (let i = 0; i < 130; i++) {
    if (!(await appIsOpen())) return;
    await setTimeout(500);
  }
  throw new Error("OneClient did not close");
}

export async function lastPlayer({ id }: Instance, player: Account, accounts: Account[]) {
  const flags = await executeSQL<{ key: string; value: string | null }>(
    databasePath(),
    `SELECT key, value FROM cluster_flags WHERE cluster_id = ${id} AND key IN ('last-account', 'skip-account-prompt')`,
  );
  if (flags.some((f) => f.key === "skip-account-prompt")) return undefined;
  const last = flags.find((f) => f.key === "last-account")?.value;
  return accounts.find((a) => a.id === last && a.id !== player.id);
}

async function launchWithoutCli(folder: string) {
  if (process.platform === "darwin") {
    await run("/usr/bin/open", ["-n", "-b", "org.polyfrost.OneClient", "--args", "--launch", folder]);
  } else {
    await open(`oneclient://launch/${encodeURIComponent(folder)}`);
  }
}

async function launchInApp(instance: Instance, player: Account, usual: Account | undefined, options: Options) {
  const { onStatus } = options;
  const swap = usual && usual.id !== player.id;
  let quiet = 0;
  const timer = setInterval(async () => {
    const stage = (await getStages()).get(instance.id);
    quiet = stage ? 0 : quiet + 1;
    if (stage) onStatus?.(stage);
    else if (quiet > 5) onStatus?.("Waiting for an answer in OneClient");
  }, 1500);
  try {
    if (swap) await oneclient("account", "use", player.id);
    await cluster(instance, "launch", "--detach");
  } finally {
    clearInterval(timer);
    if (swap) await oneclient("account", "use", usual.id);
  }
}

export async function launch(instance: Instance, options: Options = {}) {
  const { name, folder_name, id } = instance;
  const { update = getPreferenceValues<Preferences>().updateMods, account, signal } = options;
  const toast = await showToast({ style: Toast.Style.Animated, title: `Launching ${name}` });
  const say = (status: string) => {
    if (signal?.aborted) return;
    toast.message = status;
    options.onStatus?.(status);
  };
  let outdated = false;
  let started = false;
  let inApp = false;
  signal?.addEventListener("abort", () => {
    toast.title = `Cancelling ${name}`;
    toast.message = started && inApp ? "It stops as soon as it starts" : undefined;
    options.onStatus?.("Cancelling");
  });
  try {
    if (await findGame(instance)) {
      toast.style = Toast.Style.Success;
      toast.title = `${name} is already running`;
      return;
    }
    try {
      const accounts = await getAccounts();
      const usual = accounts.find((a) => a.isDefault);
      const player = account ?? usual;
      inApp = await appIsOpen();
      if (player && inApp && !(await getRunning()).length) {
        const last = await lastPlayer(instance, player, accounts);
        if (last) {
          const confirmed = await confirmAlert({
            title: `Launch as ${player.name}?`,
            message: `You last played ${name} as ${last.name}. OneClient closes first, or it would ask this again in its window.`,
            primaryAction: { title: `Launch as ${player.name}` },
          });
          if (!confirmed) throw new Cancelled();
          say("Closing OneClient");
          await orCancel(closeApp(), signal);
          inApp = false;
        }
      }
      if (update) {
        await orCancel(
          updateMods(instance, say).catch(() => {
            outdated = true;
          }),
          signal,
        );
      }
      say("Starting");
      started = true;
      if (inApp && player) await launchInApp(instance, player, usual, { ...options, onStatus: say });
      else {
        const args = ["cluster", String(id), "launch", "--detach", ...(player ? ["--account", player.id] : [])];
        await runCli(args, undefined, undefined, inApp ? undefined : signal);
      }
    } catch (error) {
      if (!isUnusable(error)) throw error;
      if (account) throw error;
      await launchWithoutCli(folder_name);
      await showHUD(`OneClient is launching ${name}${update ? " without updating mods" : ""}`);
      return;
    }
    say("Opening Minecraft");
    await orCancel(setTimeout(5000), signal);
    if (!(await findGame(instance))) {
      toast.style = Toast.Style.Failure;
      toast.title = `${name} closed while loading`;
      toast.message = undefined;
      return;
    }
    await showHUD(outdated ? `${name} is running, but some mods could not be updated` : `${name} is running`);
  } catch (error) {
    if (!(error instanceof Cancelled) && !signal?.aborted) {
      await showFailureToast(error, { title: `Could not launch ${name}` });
      return;
    }
    try {
      if (started) await killStarted(instance);
      toast.style = Toast.Style.Success;
      toast.title = `Cancelled launching ${name}`;
      toast.message = undefined;
    } catch (error) {
      await showFailureToast(error, { title: `Could not stop ${name}` });
    }
  }
}

export async function relaunch(instance: Instance) {
  const { id, name } = instance;
  const game = await findGame(instance).catch(() => undefined);
  if (!game) return launch(instance, { update: false });
  const confirmed = await confirmAlert({
    title: `Restart ${name}?`,
    message: "Unsaved progress may be lost.",
    primaryAction: { title: "Restart", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;
  const toast = await showToast({ style: Toast.Style.Animated, title: `Stopping ${name}` });
  let account: Account | undefined;
  try {
    const [last] = await executeSQL<{ value: string | null }>(
      databasePath(),
      `SELECT value FROM cluster_flags WHERE cluster_id = ${id} AND key = 'last-account'`,
    );
    account = (await getAccounts()).find((a) => a.id === last?.value);
    await kill(game);
  } catch (error) {
    await showFailureToast(error, { title: `Could not restart ${name}` });
    return;
  }
  await toast.hide();
  await launch(instance, { update: false, account });
}

export async function offerRestart(toast: Toast, instances: Instance[]) {
  const running = await getRunning().catch(() => []);
  const open = instances.filter((i) => running.some((g) => g.id === i.id));
  const [first, second] = open.map((i) => ({ title: `Restart ${i.name}`, onAction: () => void relaunch(i) }));
  toast.primaryAction = first;
  toast.secondaryAction = second;
  return open.length ? `Restart ${open.map((i) => i.name).join(" and ")} to use it` : undefined;
}

export async function cancelLaunch(instance: Instance) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Cancelling ${instance.name}`,
    message: "It stops as soon as it starts",
  });
  try {
    while ((await getStages()).has(instance.id)) await setTimeout(500);
    await killStarted(instance);
    toast.style = Toast.Style.Success;
    toast.title = `Cancelled launching ${instance.name}`;
    toast.message = undefined;
  } catch (error) {
    await showFailureToast(error, { title: `Could not stop ${instance.name}` });
  }
}
