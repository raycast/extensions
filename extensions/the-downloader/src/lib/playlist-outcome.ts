import { plural } from "./format.js";
import { errorSummary } from "./run.js";
import { SITE_BLOCK_REASON } from "./site-block.js";
import { unavailableVideos } from "./ytdlp.js";

/** What a finished list download tells the user: the toast Download and Fast Download both show. */
export type PlaylistOutcome = {
  /** False for a failure: a red toast, and no entry among the downloads that worked. */
  ok: boolean;
  title: string;
  message: string;
};

export type PlaylistResult = {
  /** Videos this run saved. */
  saved: number;
  /** Videos the download archive skipped, saved by an earlier run. */
  alreadySaved: number;
  /** The videos the run was to take, when yt-dlp counted them. */
  total?: number;
  /** yt-dlp's error output, when some videos failed. */
  failure?: string;
  /** The run was stopped at a site block (see `isSiteBlockError`). */
  blocked?: boolean;
  /** The YouTube cooldown this failure started, when it did. */
  notice?: { title: string; message: string };
  /** "video", or "file" for audio. */
  noun: string;
  /** How the command says to ask for the rest: "Download" in the form, "Run" in Fast Download. */
  verb: string;
  /** The per-run limit ended the run, so the list may have more videos (see `VideoDownloadResult.more`). */
  more?: boolean;
};

/**
 * Sort a list download's result into what to say. A run with no new video and
 * an error that another try could get past is a failure, whatever was saved
 * before; videos that are private or removed are not, since no try brings them.
 */
export function playlistOutcome(o: PlaylistResult): PlaylistOutcome {
  const { saved, alreadySaved, failure, noun } = o;
  const savedText = alreadySaved
    ? `${plural(saved, noun)} saved, ${alreadySaved} already there.`
    : `${saved}${o.total ? ` of ${o.total}` : ""} ${noun}${(o.total ?? saved) === 1 ? "" : "s"} saved.`;
  const again = ` ${o.verb} it again for the rest: saved ones are skipped.`;
  // The limit ended the run before the list did: the next run goes on from here.
  const left = o.total === undefined ? undefined : o.total - saved - alreadySaved;
  const next =
    o.more && (left === undefined || left > 0)
      ? ` ${o.verb} it again for the next ones${left ? ` (${left} left)` : ""}.`
      : "";
  const fail = (title: string, message: string): PlaylistOutcome => ({ ok: false, title, message });
  const done = (message: string): PlaylistOutcome => ({ ok: true, title: "Playlist Downloaded", message });

  // YouTube cutting the playlist short by rate-limiting is no success.
  if (failure && o.notice) return fail(o.notice.title, `${savedText} ${o.notice.message}${again}`);
  // The site refused further requests: the rest would only have failed, one by one.
  if (o.blocked) {
    return fail(
      "Site Stopped the Download",
      `${savedText} ${SITE_BLOCK_REASON} Try again later: saved ones are skipped.`,
    );
  }
  // Exit 0 with nothing saved (every video filtered out) is no success.
  if (saved === 0 && alreadySaved === 0) {
    return fail("Nothing Downloaded", "yt-dlp found no videos to download in this playlist.");
  }
  if (!failure) {
    if (saved > 0) return done(alreadySaved || next ? `${savedText}${next}` : plural(saved, noun));
    return { ok: true, title: "Already Downloaded", message: alreadyThere(o) };
  }
  // Some videos of a playlist are often private or gone: say how many were saved, and why not all.
  const gone = unavailableVideos(failure);
  if (gone) {
    return {
      ok: true,
      title: saved > 0 ? "Playlist Downloaded" : "Already Downloaded",
      message: `${savedText} ${plural(gone, noun)} ${gone === 1 ? "is" : "are"} private or removed: skipped.${next}`,
    };
  }
  const message = `${savedText} ${errorSummary(failure, 200)}${again}`;
  return saved > 0 ? done(message) : fail("Download Failed", message);
}

function alreadyThere(o: PlaylistResult): string {
  const { alreadySaved: n, noun } = o;
  return n === 1 ? `The ${noun} is in the folder already.` : `All ${plural(n, noun)} are in the folder already.`;
}
