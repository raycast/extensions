import { CURATED_TV_APPS, findAppByNameOrId } from "../core/app-catalog";
import { listCustomApps, listPairedTvs, resolveActiveTv } from "../core/device-registry";
import { launchTvApp, openUrlOrMediaOnTv } from "../core/router";
import { searchYouTubeVideos } from "../protocols/youtube-lounge/lounge-client";

type Input = {
  /**
   * App name (e.g. "Netflix", "Plex", "YouTube"), full URL / deep link, or YouTube video search query to play.
   */
  target: string;
  /**
   * Set to true if the user wants to search YouTube and immediately play the top matching video rather than opening the search results grid.
   */
  playTopYouTubeMatch?: boolean;
  /**
   * Queue mode when playing a YouTube video: "play_now" (default), "play_next", or "add_to_queue".
   */
  queueMode?: "play_now" | "play_next" | "add_to_queue";
  /**
   * Optional start timestamp in seconds for YouTube videos.
   */
  startSeconds?: number;
  /**
   * Optional paired TV name to target. Defaults to the active TV.
   */
  tvName?: string;
};

export default async function tool(input: Input) {
  const [allTvs, activeTv, customApps] = await Promise.all([listPairedTvs(), resolveActiveTv(), listCustomApps()]);
  const tv =
    (input.tvName ? allTvs.find((t) => t.name.toLowerCase().includes(input.tvName!.toLowerCase())) : undefined) ??
    activeTv;

  if (!tv) {
    throw new Error("No Android TV is paired yet.");
  }

  const raw = input.target.trim();

  // 1. Direct app launch check
  const matchedApp = customApps.find((a) => a.name.toLowerCase() === raw.toLowerCase()) ?? findAppByNameOrId(raw);

  if (matchedApp && !raw.includes("://") && !input.playTopYouTubeMatch && !input.queueMode) {
    const res = await launchTvApp(matchedApp, tv);
    return JSON.stringify({
      ok: true,
      launched: matchedApp.name,
      method: res.method,
      tvName: res.tv.name,
      availableApps: CURATED_TV_APPS.map((a) => a.name),
    });
  }

  // 2. Natural-language "play <video query> on YouTube" -> resolve top YouTube video ID!
  if (input.playTopYouTubeMatch && !/^https?:\/\//i.test(raw)) {
    const hits = await searchYouTubeVideos(raw, 3);
    if (hits.length > 0) {
      const top = hits[0];
      const url = `https://www.youtube.com/watch?v=${top.videoId}`;
      const res = await openUrlOrMediaOnTv(url, {
        queueAction: input.queueMode ?? "play_now",
        forceStartSeconds: input.startSeconds,
        targetTv: tv,
      });
      return JSON.stringify({
        ok: true,
        videoTitle: top.title,
        channel: top.channelTitle,
        videoId: top.videoId,
        summary: res.summary,
      });
    }
  }

  // 3. URL, deep link, or YouTube search query
  const res = await openUrlOrMediaOnTv(raw, {
    queueAction: input.queueMode,
    forceStartSeconds: input.startSeconds,
    targetTv: tv,
  });

  return JSON.stringify({
    ok: true,
    summary: res.summary,
    tvName: res.tv.name,
  });
}
