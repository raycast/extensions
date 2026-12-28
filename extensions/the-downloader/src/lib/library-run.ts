import fs from "node:fs";
import path from "node:path";
import { environment, getPreferenceValues, open } from "@raycast/api";
import { forceIpv4, getDenoPath, getIdleTimeoutMs, getffmpegPath, getffprobePath, getytdlPath } from "../utils.js";
import { ytdlpConfigUsed } from "./config.js";
import { loadHistory } from "./history.js";
import { LibraryItem, libraryRoot } from "./library.js";
import {
  LibraryOrder,
  LibrarySettings,
  offerFiles,
  readLibrarySettings,
  readerNeeded,
  startReader,
  writeLibrarySettings,
} from "./library-queue.js";
import { isReadable } from "./library-text.js";
import { localTranscriptMaxSeconds, localTranscriptOn } from "./limits.js";
import { localTool } from "./local-speech.js";
import { playerCommand, playerPage, startPlayer } from "./play-at.js";
import { workerFile } from "./worker-file.js";

// The library as the commands use it: its folder, its settings from the preferences, and what is added to it by hand.

export const libraryDir = () => libraryRoot(environment.supportPath);

export function libraryOn(): boolean {
  return getPreferenceValues<ExtensionPreferences>().library === true;
}

function currentSettings(): LibrarySettings {
  const local = localTranscriptOn() ? localTool() : undefined;
  const maxSeconds = localTranscriptMaxSeconds();
  return {
    schema: 1,
    on: libraryOn(),
    worker: { path: workerFile(environment.assetsPath), execPath: process.execPath },
    tools: {
      ytdlPath: getytdlPath(),
      ffmpegPath: getffmpegPath(),
      ffprobePath: getffprobePath(),
      denoPath: getDenoPath(),
      forceIpv4: forceIpv4 === true,
      idleMs: getIdleTimeoutMs(),
      ...(ytdlpConfigUsed() ? { useConfig: true } : {}),
    },
    ...(local ? { local: { ...local, ...(maxSeconds === undefined ? {} : { maxSeconds }) } } : {}),
  };
}

let synced = false;

/**
 * Pass the preferences on to the processes that have none, and have what still waits read. Once per run of a command;
 * nothing is looked up while the library is off and never was on. Never throws.
 */
export function syncLibrary(): void {
  if (synced) return;
  synced = true;
  try {
    const root = libraryDir();
    if (!libraryOn() && !readLibrarySettings(root)?.on) return;
    writeLibrarySettings(root, currentSettings());
    if (readerNeeded(root)) startReader(root);
  } catch {
    /* tried again by the next command */
  }
}

/** Have files read into the library now; how many were added. */
export function addToLibrary(orders: LibraryOrder[], o: { skipKnown?: boolean } = {}): number {
  const root = libraryDir();
  writeLibrarySettings(root, currentSettings());
  const added = offerFiles(root, orders, o);
  if (added > 0) startReader(root);
  return added;
}

/** Everything in Download History whose file is still there and isn't in the library yet. */
export async function addHistory(): Promise<number> {
  const entries = await loadHistory();
  const orders = entries.flatMap((e): LibraryOrder[] => {
    if (e.status !== "done" || !e.filePath || !isReadable(e.filePath)) return [];
    // A playlist's entry has its last file, and the list's name and link.
    const own = e.items === undefined;
    return [
      {
        filePath: e.filePath,
        kind: e.kind,
        at: e.finishedAt,
        ...(own ? { url: e.url, title: e.title, uploader: e.uploader } : {}),
        ...(own ? { thumbnail: e.thumbnail, duration: e.duration } : {}),
      },
    ];
  });
  return addToLibrary(orders, { skipKnown: true });
}

const MAX_ADDED = 5_000;

/**
 * The files chosen, and in the folders chosen everything with words in it. Not what a link in them leads to: that is
 * outside of what was chosen, or the same folder over and over.
 */
export function readableFiles(chosen: string[]): string[] {
  const files: string[] = [];
  const look = (target: string, asked: boolean) => {
    if (files.length >= MAX_ADDED) return;
    let stat: fs.Stats;
    try {
      stat = asked ? fs.statSync(target) : fs.lstatSync(target);
    } catch {
      return;
    }
    if (stat.isDirectory()) {
      let names: string[] = [];
      try {
        names = fs.readdirSync(target);
      } catch {
        /* not allowed in */
      }
      for (const name of names) if (!/^(\.|node_modules$|\$)/.test(name)) look(path.join(target, name), false);
    } else if (asked || (stat.isFile() && isReadable(target) && stat.size > 0)) {
      files.push(target);
    }
  };
  for (const target of chosen) look(target, true);
  return files;
}

const AUDIO = /\.(mp3|m4a|m4b|aac|opus|ogg|oga|flac|wav|wma|mka|aiff?)$/i;
const PAGE = /\.(html?|md|markdown)$/i;

export function addFiles(files: string[]): number {
  const orders = files.map((filePath): LibraryOrder => ({
    filePath,
    kind: AUDIO.test(filePath)
      ? "audio"
      : PAGE.test(filePath)
        ? "website"
        : /\.txt$/i.test(filePath)
          ? "file"
          : "video",
    at: fs.statSync(filePath, { throwIfNoEntry: false })?.mtimeMs ?? Date.now(),
  }));
  return addToLibrary(orders, { skipKnown: true });
}

/** Play a file from a moment: in a player that can be told where to start, else in the browser. */
export async function playAt(item: Pick<LibraryItem, "filePath" | "title">, seconds: number): Promise<void> {
  const command = playerCommand(item.filePath, seconds);
  if (command) return startPlayer(command);
  const page = path.join(libraryDir(), "play.html");
  fs.writeFileSync(page, playerPage(item.filePath, seconds, item.title), { mode: 0o600 });
  await open(page);
}
