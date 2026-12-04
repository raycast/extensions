import { LaunchType, Toast, environment, showToast } from "@raycast/api";

import { noticeText } from "./lib/present";
import { claimNotice, listRenders, type Render } from "./lib/runner";

// Older endings are claimed quietly, so the first run doesn't announce renders from days ago.
const RECENT_MS = 10 * 60 * 1000;

/**
 * Runs in the background every few seconds and tells you once when a render ends. With Raycast closed,
 * the toast shows as a HUD at the bottom of the screen.
 */
export default async function CheckRenders() {
  try {
    await check();
  } catch {
    // Best effort, every few seconds: a failed check is retried on the next run. If showing a notice
    // fails, that render's notice is lost, but it still shows in Manage Renders. There's no one to
    // show an error to in the background.
  }
}

async function check() {
  const renders = listRenders(environment.supportPath);
  const running = renders.filter((r) => r.status === "running");

  const ended = renders.filter((r) => r.status !== "running" && claimNotice(r));
  // You stopped it yourself, so there's nothing to tell you.
  const news = ended.filter((r) => r.status !== "stopped" && (r.endedAt ?? 0) > Date.now() - RECENT_MS);

  if (news.length > 0) {
    await announce(news);
  } else if (environment.launchType === LaunchType.UserInitiated) {
    // Run by hand: say what's going on instead of nothing.
    await showToast({
      style: Toast.Style.Success,
      title: running.length ? `${running.length} rendering` : "Nothing rendering",
    });
  }
}

async function announce(news: Render[]) {
  const failed = news.filter((r) => r.status === "failed" || r.status === "lost");
  if (news.length === 1) {
    await showToast({ style: failed.length ? Toast.Style.Failure : Toast.Style.Success, title: noticeText(news[0]) });
    return;
  }
  await showToast({
    style: failed.length ? Toast.Style.Failure : Toast.Style.Success,
    title: failed.length ? `${news.length} renders ended, ${failed.length} failed` : `${news.length} renders finished`,
  });
}
