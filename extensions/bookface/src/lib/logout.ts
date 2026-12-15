import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { showError } from "@chrismessina/raycast-kit";
import { Alert, Cache, Clipboard, confirmAlert, environment, LocalStorage, showToast, Toast } from "@raycast/api";
import { INSTALL_COMMAND, isUnauthedMessage, resolveYcPath, stripAnsi, truncate } from "./yc";

const execFileAsync = promisify(execFile);

// Everything this extension saved under the old login: cached results (YC
// Account, Ask YC answers, the version check) and LocalStorage (recent
// searches and questions), both scoped to this extension. useCachedPromise
// keeps each hook's results in its own namespace, a subdirectory of the cache
// directory, and Cache.clear() clears only its own directory, so each
// namespace is cleared through its own Cache. The sidebar and details choices
// live in the root Cache and reset too.
async function clearSavedData() {
  new Cache().clear();
  const cacheDir = join(environment.supportPath, Cache.STORAGE_DIRECTORY_NAME);
  const entries = await readdir(cacheDir, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const entry of entries) {
    if (entry.isDirectory()) new Cache({ namespace: entry.name }).clear();
  }
  await LocalStorage.clear();
}

// `yc logout` clears credentials from ~/.yc. It's destructive (you'll need to
// `yc login` again), so confirm first; reports via toast. Shared by the Log out
// of YC command and YC Account's action. Resolves true once logged out
// (including "already logged out"), even if clearing saved data then failed.
export async function logOutOfYc(): Promise<boolean> {
  const binary = resolveYcPath();
  if (!binary) {
    await showError(new Error("YC CLI not found."), {
      title: "YC CLI not found",
      message: `Install it with: ${INSTALL_COMMAND}`,
    });
    return false;
  }

  const confirmed = await confirmAlert({
    title: "Log out of YC?",
    message:
      "This clears your stored YC CLI credentials from ~/.yc and this extension's saved results and recent searches. You'll need to run yc login again to use the extension.",
    primaryAction: { title: "Log Out", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return false;

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Logging out…",
  });
  let title = "Logged out of YC";
  try {
    await execFileAsync(binary, ["logout"], {
      timeout: 30_000,
      maxBuffer: 1024 * 1024,
    });
  } catch (raw) {
    const err = raw as Error & { stdout?: string; stderr?: string };
    const message = truncate(stripAnsi(err.stderr || err.stdout || err.message || "Unknown error").trim(), 300);
    // Already logged out reads as a success, not a failure.
    if (!isUnauthedMessage(message)) {
      // Mutate the existing animated toast rather than spawning a second one,
      // and attach a Copy Error action per House Style.
      toast.style = Toast.Style.Failure;
      toast.title = "Logout failed";
      toast.message = message;
      toast.primaryAction = { title: "Copy Error", onAction: () => Clipboard.copy(message) };
      return false;
    }
    title = "Already logged out";
  }

  // Logged out either way; a failure here is reported as itself, not as a
  // failed logout.
  try {
    await clearSavedData();
  } catch (raw) {
    const message = raw instanceof Error ? raw.message : String(raw);
    toast.style = Toast.Style.Failure;
    toast.title = `${title}, but saved results weren't cleared`;
    toast.message = message;
    toast.primaryAction = { title: "Copy Error", onAction: () => Clipboard.copy(message) };
    return true;
  }
  toast.style = Toast.Style.Success;
  toast.title = title;
  toast.message = "Cleared credentials and saved results";
  return true;
}
