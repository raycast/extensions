import { getPreferenceValues } from "@raycast/api";
import type { DownloadInit } from "../download-session.js";
import type { NewJobOf } from "./client.js";
import type {
  FileJobSpec,
  GalleryJobSpec,
  JobTitles,
  ThumbnailJobSpec,
  TranscriptJobSpec,
  WebsiteJobSpec,
} from "./files.js";
import { initOf, laterLogin, reservationOf } from "./video-job.js";
import { visitorSpec } from "../config.js";
import { isYouTube } from "../detect.js";
import type { RateLimitCheck } from "../rate-limit.js";
import type { VisitorSpec } from "../visitor.js";

// The orders for the kinds that are not videos, built from what each command already has. Like videoJob, only plain
// data goes into them: the worker sets up its own abort signal and callbacks.

/** On unless turned off; a preference Raycast has not stored yet reads as unset. */
function notifyWhenFinished(): boolean {
  return getPreferenceValues<ExtensionPreferences>().notifyWhenFinished !== false;
}

/** Who a page or a file is asked for as, where that can be told. */
function visitor(): { visitor?: VisitorSpec } {
  const spec = visitorSpec();
  return spec ? { visitor: spec } : {};
}

/** The words for a gallery that needs a login, from the browser set under Cookies from Browser. */
export function galleryLoginHint(browserLabel: string | undefined): string {
  return browserLabel
    ? `Sign in to the site in ${browserLabel}, or change the browser in preferences.`
    : "Set Cookies from Browser in preferences to use your browser's session.";
}

export function galleryJob(o: {
  init: DownloadInit;
  binaryPath: string;
  options: GalleryJobSpec["options"];
  titles: JobTitles;
  loginHint: string;
}): NewJobOf<"gallery"> {
  return {
    kind: "gallery",
    init: initOf(o.init),
    binaryPath: o.binaryPath,
    options: o.options,
    titles: o.titles,
    loginHint: o.loginHint,
    notify: notifyWhenFinished(),
  };
}

/** The page's link and folder are the download's own. */
export function websiteJob(o: {
  init: DownloadInit;
  save: WebsiteJobSpec["save"];
  linked?: WebsiteJobSpec["linked"];
  titles: JobTitles;
}): NewJobOf<"website"> {
  return {
    kind: "website",
    init: initOf(o.init),
    url: o.init.url,
    folder: o.init.folder,
    save: o.save,
    linked: o.linked,
    titles: o.titles,
    ...visitor(),
    notify: notifyWhenFinished(),
  };
}

export function thumbnailJob(o: {
  init: DownloadInit;
  binaryPath: string;
  options: ThumbnailJobSpec["options"];
}): NewJobOf<"thumbnail"> {
  return {
    kind: "thumbnail",
    init: initOf(o.init),
    binaryPath: o.binaryPath,
    options: { ...o.options, ...laterLogin(o.options.url, o.options.cookiesFromBrowser) },
    notify: notifyWhenFinished(),
  };
}

/**
 * The video's link and the folder the transcript goes to are the download's own. `local`: a video without captions
 * is transcribed on this computer (the Download form only), with the YouTube hour's slot `rateCheck` reserved for its
 * audio download.
 */
export function transcriptJob(o: {
  init: DownloadInit;
  language: string;
  tools: TranscriptJobSpec["tools"];
  cookiesFromBrowser?: string;
  local?: TranscriptJobSpec["local"];
  rateCheck?: RateLimitCheck;
}): NewJobOf<"transcript"> {
  const reservation = o.local && o.rateCheck ? reservationOf(o.rateCheck, 1) : undefined;
  return {
    kind: "transcript",
    init: initOf(o.init),
    url: o.init.url,
    folder: o.init.folder,
    language: o.language,
    tools: o.tools,
    cookiesFromBrowser: o.cookiesFromBrowser,
    ...laterLogin(o.init.url, o.cookiesFromBrowser),
    ...(o.local ? { local: o.local } : {}),
    ...(reservation ? { reservation } : {}),
    // The session the audio download counts in, for the cooldown a refusal of it starts.
    ...(o.local && o.rateCheck && isYouTube(o.init.url)
      ? { youtube: { cookiesFromBrowser: o.cookiesFromBrowser, session: o.rateCheck.session } }
      : {}),
    notify: notifyWhenFinished(),
  };
}

/** A link straight to a file: its link and folder are the download's own. */
export function fileJob(o: {
  init: DownloadInit;
  titles: JobTitles;
  politeWaitMs?: FileJobSpec["politeWaitMs"];
  page?: FileJobSpec["page"];
}): NewJobOf<"file"> {
  return {
    kind: "file",
    init: initOf(o.init),
    url: o.init.url,
    folder: o.init.folder,
    titles: o.titles,
    ...visitor(),
    ...(o.politeWaitMs ? { politeWaitMs: o.politeWaitMs } : {}),
    ...(o.page ? { page: o.page } : {}),
    notify: notifyWhenFinished(),
  };
}
