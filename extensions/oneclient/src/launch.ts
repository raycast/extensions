import { Alert, confirmAlert, getPreferenceValues, LocalStorage, open, showHUD, showToast, Toast } from "@raycast/api";
import { executeSQL, showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { getAccounts } from "./accounts";
import { cluster, isUnusable, oneclient, runCli, runOnce, whenFree } from "./cli";
import { Game, getRunning, getStages, kill } from "./games";
import { Instance } from "./instances";
import { getContent, hashes } from "./packages";
import { databasePath } from "./paths";
import { Account } from "./redact";
import { inTurn } from "./turn";

const run = promisify(execFile);

interface Options {
  update?: boolean;
  account?: Account;
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
}

class Canceled extends Error {}

function orCancel<T>(work: Promise<T>, signal?: AbortSignal) {
  if (!signal) return work;
  const canceled = new Promise<never>((_, reject) => {
    if (signal.aborted) reject(new Canceled());
    signal.addEventListener("abort", () => reject(new Canceled()), { once: true });
  });
  return Promise.race([work, canceled]);
}

async function updateMods(instance: Instance, say: (status: string) => void, signal?: AbortSignal) {
  say("Checking for updates");
  await runCli(["cluster", String(instance.id), "package", "outdated", "--check"], undefined, undefined, signal);
  const old = (await getContent([instance])).filter((c) => c.enabled && c.update);
  if (!old.length || signal?.aborted) return;
  say(old.length === 1 ? `Updating ${old[0].name}` : `Updating ${old.length} mods and packs`);
  await whenFree(() => runOnce(["cluster", String(instance.id), "package", "update", ...hashes(old)]), signal);
}

const findGame = async ({ id }: Instance) => (await getRunning()).find((game) => game.id === id);

async function killStarted(instance: Instance) {
  for (let quiet = 0; quiet < 10; quiet++) {
    const game = await findGame(instance);
    if (game) {
      await kill(game);
      return true;
    }
    if ((await getStages()).has(instance.id)) quiet = 0;
    await setTimeout(300);
  }
  return false;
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

const SWAPPED = "swapped-account";
const STUCK = "your usual account could not be set back";

async function restoreAccount() {
  const swapped = await LocalStorage.getItem<string>(SWAPPED);
  if (!swapped) return;
  const [usual, player] = swapped.split(" ");
  const accounts = await getAccounts();
  if (accounts.some((a) => a.id === player && a.isDefault) && accounts.some((a) => a.id === usual)) {
    await oneclient("account", "use", usual);
  }
  await LocalStorage.removeItem(SWAPPED);
}

async function launchInApp(
  instance: Instance,
  player: Account,
  usual: Account | undefined,
  putBack: () => Promise<void>,
  onStatus: (status: string) => void,
) {
  const swap = usual && usual.id !== player.id;
  let quiet = 0;
  const timer = setInterval(async () => {
    const stage = (await getStages().catch(() => undefined))?.get(instance.id);
    quiet = stage ? 0 : quiet + 1;
    if (stage) onStatus(stage);
    else if (quiet > 5) onStatus("Waiting for an answer in OneClient");
  }, 1500);
  try {
    if (swap) {
      await LocalStorage.setItem(SWAPPED, `${usual.id} ${player.id}`);
      await oneclient("account", "use", player.id);
    }
    await cluster(instance, "launch", "--detach");
  } finally {
    clearInterval(timer);
    if (swap) await putBack().catch(() => {});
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
  let updating = false;
  let restored = true;
  let started = false;
  let game: Game | undefined;
  let inApp = false;
  const putBack = async () => {
    restored = false;
    await restoreAccount();
    restored = true;
  };
  const fail = (error: unknown, title: string) => {
    const reason = error instanceof Error ? error.message : String(error);
    return showFailureToast(error, { title, message: restored ? reason : `${reason}, and ${STUCK}` });
  };
  signal?.addEventListener("abort", () => {
    toast.title = `Canceling ${name}`;
    if (updating) toast.message = "Finishing the mod updates first";
    else toast.message = started && inApp ? "It stops as soon as it starts" : undefined;
    options.onStatus?.("Canceling");
  });
  const alreadyRunning = async () => {
    if (!(await findGame(instance))) return false;
    toast.style = Toast.Style.Success;
    toast.title = `${name} is already running`;
    toast.message = undefined;
    return true;
  };
  try {
    if (await alreadyRunning()) return;
    try {
      const launched = await inTurn(
        async () => {
          if (await alreadyRunning()) return false;
          await putBack();
          const accounts = await orCancel(getAccounts(), signal);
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
              if (!confirmed) throw new Canceled();
              if (!(await getRunning()).length && ![...(await getStages()).keys()].some((id) => id !== instance.id)) {
                say("Closing OneClient");
                await orCancel(closeApp(), signal);
                inApp = false;
              }
            }
          }
          if (update) {
            updating = true;
            await updateMods(instance, say, signal).catch(() => {
              outdated = true;
            });
            updating = false;
          }
          if (await alreadyRunning()) return false;
          signal?.throwIfAborted();
          say("Starting");
          started = true;
          try {
            if (inApp && player) await launchInApp(instance, player, usual, putBack, say);
            else {
              const args = ["cluster", String(id), "launch", "--detach", ...(player ? ["--account", player.id] : [])];
              await runCli(args, undefined, undefined, inApp ? undefined : signal);
            }
            for (let tries = 0; tries < 17 && !signal?.aborted; tries++) {
              game = await findGame(instance);
              if (game) break;
              await setTimeout(300);
            }
          } finally {
            if (signal?.aborted) {
              await killStarted(instance);
              started = false;
            }
          }
          return true;
        },
        () => say("Waiting for another launch"),
        signal,
      );
      if (!launched) return;
    } catch (error) {
      if (!isUnusable(error) || account || signal?.aborted) throw error;
      await launchWithoutCli(folder_name);
      await showHUD(
        `OneClient is launching ${name}${update ? " without updating mods" : ""}${restored ? "" : `, but ${STUCK}`}`,
      );
      return;
    }
    say("Opening Minecraft");
    await orCancel(setTimeout(5000), signal);
    const running = await findGame(instance);
    signal?.throwIfAborted();
    const problems = [...(outdated ? ["some mods could not be updated"] : []), ...(restored ? [] : [STUCK])];
    if (!running) {
      toast.style = Toast.Style.Failure;
      toast.title = `${name} closed while loading`;
      toast.message = problems.length ? `But ${problems.join(" and ")}` : undefined;
      return;
    }
    await showHUD(`${name} is running${problems.length ? `, but ${problems.join(" and ")}` : ""}`);
  } catch (error) {
    if (!(error instanceof Canceled) && !signal?.aborted) {
      await fail(error, `Could not launch ${name}`);
      return;
    }
    try {
      if (started) await (game ? kill(game) : killStarted(instance));
      toast.style = Toast.Style.Success;
      toast.title = `Canceled launching ${name}`;
      toast.message = restored ? undefined : `But ${STUCK}`;
    } catch (error) {
      await fail(error, `Could not stop ${name}`);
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
    title: `Canceling ${instance.name}`,
    message: "It stops as soon as it starts",
  });
  try {
    const stopped = await killStarted(instance);
    toast.style = stopped ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = stopped ? `Canceled launching ${instance.name}` : `${instance.name} is not starting`;
    toast.message = stopped ? undefined : "Nothing was stopped. Cancel again if it starts";
  } catch (error) {
    await showFailureToast(error, { title: `Could not stop ${instance.name}` });
  }
}
