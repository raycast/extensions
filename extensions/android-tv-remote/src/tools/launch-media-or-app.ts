import { Tool } from "@raycast/api";
import { CURATED_TV_APPS, findExactApp } from "../core/app-catalog";
import { getScannedAppsForTv, listCustomApps, resolveRequestedTv } from "../core/device-registry";
import { launchScannedTvApp, launchTvApp, openUrlOrMediaOnTv } from "../core/router";

type Input = {
  /**
   * Exact app name (e.g. "Netflix", "Plex", "YouTube"), full URL / deep link, or YouTube video search query to open on the TV.
   */
  target: string;
  /**
   * Optional start timestamp in seconds for YouTube or direct media streams.
   */
  startSeconds?: number;
  /**
   * Optional paired TV name to target. Defaults to the active TV.
   */
  tvName?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const tv = await resolveRequestedTv(input.tvName);
  const raw = input.target.trim();
  const info: Array<{ name: string; value: string }> = [
    { name: "TV", value: tv.name },
    { name: "Target", value: raw },
  ];
  if (input.startSeconds !== undefined && input.startSeconds > 0) {
    info.push({ name: "Start At", value: `${Math.floor(input.startSeconds)}s` });
  }
  return {
    message: `Open "${raw}" on ${tv.name}?`,
    info,
  };
};

export default async function tool(input: Input) {
  const tv = await resolveRequestedTv(input.tvName);
  const [customApps, scannedApps] = await Promise.all([listCustomApps(), getScannedAppsForTv(tv.id)]);

  const raw = input.target.trim();
  if (!raw) {
    throw new Error("Provide a target app name, URL, or YouTube search query.");
  }

  // 1. Direct exact app launch check (so multi-word queries like "YouTube lofi beats" search YouTube instead of launching blank YouTube)
  if (!raw.includes("://") && !raw.includes(".")) {
    const scannedHit = scannedApps.find(
      (s) => s.name.toLowerCase() === raw.toLowerCase() || s.packageId.toLowerCase() === raw.toLowerCase()
    );
    if (scannedHit) {
      const res = await launchScannedTvApp(scannedHit, tv);
      return JSON.stringify({
        ok: true,
        launched: scannedHit.name,
        method: res.method,
        tvName: res.tv.name,
      });
    }

    const matchedApp =
      customApps.find(
        (a) =>
          a.id === raw.toLowerCase() ||
          a.name.toLowerCase() === raw.toLowerCase() ||
          a.packageId.toLowerCase() === raw.toLowerCase()
      ) ?? findExactApp(raw);

    if (matchedApp) {
      const res = await launchTvApp(matchedApp, tv);
      return JSON.stringify({
        ok: true,
        launched: matchedApp.name,
        method: res.method,
        tvName: res.tv.name,
        availableApps: CURATED_TV_APPS.map((a) => a.name),
      });
    }
  }

  // 2. URL, deep link, or YouTube search query
  const res = await openUrlOrMediaOnTv(raw, {
    forceStartSeconds: input.startSeconds,
    targetTv: tv,
  });

  return JSON.stringify({
    ok: true,
    summary: res.summary,
    tvName: res.tv.name,
  });
}
