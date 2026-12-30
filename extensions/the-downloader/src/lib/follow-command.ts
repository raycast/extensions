import { LaunchType, Toast, environment, showToast } from "@raycast/api";
import { checkFollows } from "./follow-check.js";
import { followDeps, followsDir } from "./follow-run.js";
import { markBackgroundRun, readFollows } from "./follow-store.js";
import { plural } from "./format.js";
import { settleOnStart } from "./jobs/env.js";

/**
 * Look for what is new in the followed channels. In the background most runs only see that nothing is due; run by hand,
 * it reads every channel now.
 */
export async function checkFollowedChannels(): Promise<void> {
  const root = followsDir();
  const byHand = environment.launchType === LaunchType.UserInitiated;
  if (!byHand) markBackgroundRun(root);
  const follows = readFollows(root);
  if (follows.length === 0) {
    if (byHand) await showToast({ style: Toast.Style.Failure, title: "No Followed Channels" });
    return;
  }
  const toast = byHand
    ? await showToast({ style: Toast.Style.Animated, title: `Checking ${plural(follows.length, "channel")}` })
    : undefined;
  // What finished since is recorded first, and the queue moves on.
  await settleOnStart();
  const known = new Map(follows.map((f) => [f.id, f.seen.length]));
  const done = await checkFollows(root, followDeps(), { force: byHand, waitMs: byHand ? 60_000 : 0 });
  if (!toast) return;
  const now = readFollows(root);
  const fresh = now.reduce((sum, f) => sum + Math.max(0, f.seen.length - (known.get(f.id) ?? f.seen.length)), 0);
  const failed = now.filter((f) => f.lastError && !f.paused);
  toast.style = done && failed.length === 0 ? Toast.Style.Success : Toast.Style.Failure;
  toast.title = !done ? "Channels Are Being Checked Already" : fresh > 0 ? `${fresh} New` : "Nothing New";
  toast.message = failed.length > 0 ? `Couldn't check ${failed.map((f) => f.title).join(", ")}` : undefined;
}
