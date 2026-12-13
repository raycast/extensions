import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

export type Song = {
  kind: "song";
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  favorite: boolean;
};
export type Music =
  | Song
  | {
      kind: "album" | "playlist" | "artist";
      id: string;
      title: string;
      artist?: string;
      count?: number;
      pinned: boolean;
    };
export type Mode = "play" | "next" | "enqueue";
export type Control = "play" | "pause" | "toggle" | "previous" | "next";
export type Edit = "jump" | "up" | "down" | "remove";
export type Cursor = [number, number];
type Results = {
  history: { rows: Song[]; next: Cursor | null };
  now: {
    song: Song | null;
    playing: boolean;
    buffering: boolean;
    device: string | null;
    position: number;
  };
  quick: Music[];
  search: Music[];
  playlists: Music[];
  week: {
    ms: number;
    plays: number;
  };
  devices: {
    id: string;
    title: string;
    active: boolean;
    song?: string;
    via?: string;
  }[];
  queue: {
    start?: number;
    previous: number | null;
    next: number | null;
    revision: string;
    rows: { index: number; song: Song; current: boolean }[];
    reorder: boolean;
    total: number;
  };
} & Record<
  "control" | "edit" | "play" | "output" | "add" | "favorite",
  boolean
>;
type Args = {
  history: { after?: Cursor };
  queue: { start?: number };
  search: { query: string };
  control: { action: Control };
  play: { id: string; mode: Mode };
  edit: { revision: string; index: number; action: Edit };
  output: { id: string };
  favorite: { id: string; on: boolean };
  add: { id: string; playlist: string };
};
export function request<K extends keyof Results>(
  op: K,
  ...args: K extends keyof Args ? [Args[K]] : []
): Promise<Results[K]> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({
      path: join(homedir(), ".nori-api", "active"),
      allowHalfOpen: true,
    });
    socket.setEncoding("utf8");
    let reply = "";
    socket.setTimeout(15000, () =>
      socket.destroy(new Error("nori took too long to respond.")),
    );
    socket.on("connect", () => socket.end(JSON.stringify({ op, ...args[0] })));
    socket.on("data", (chunk) => {
      reply += chunk;
      if (reply.length > 8 * 1024 * 1024)
        socket.destroy(new Error("The nori response is too large."));
    });
    socket.once("error", (e: NodeJS.ErrnoException) =>
      reject(
        e.code
          ? new Error("Open nori and enable Local API in Settings → Library.")
          : e,
      ),
    );
    socket.once("end", () => {
      try {
        const result = JSON.parse(reply);
        if ("data" in result) resolve(result.data);
        else reject(new Error(result.error));
      } catch {
        reject(new Error("No response from nori. Refresh and try again."));
      }
    });
  });
}
export function time(ms: number) {
  const minutes = Math.floor(ms / 60000);
  if (!minutes && ms > 0) return "<1m";
  return minutes >= 60
    ? [Math.floor(minutes / 60) + "h", minutes % 60 ? (minutes % 60) + "m" : ""]
        .filter(Boolean)
        .join(" ")
    : minutes + "m";
}

export function watch(what: "outputs" | "player", refresh: () => void) {
  let stopped = false;
  let delay = 500;
  let retry: ReturnType<typeof setTimeout>;
  let socket: ReturnType<typeof createConnection>;
  function connect(reconnecting: boolean) {
    socket = createConnection({ path: join(homedir(), ".nori-api", "active") });
    socket.once("connect", () => {
      socket.write("watch-" + what + "\n");
      if (reconnecting) refresh();
    });
    socket.on("data", () => {
      delay = 500;
      refresh();
    });
    // Both EOF and socket errors reach close. Only retry the subscription, never an edit.
    socket.on("error", () => socket.destroy());
    socket.once("close", () => {
      if (stopped) return;
      retry = setTimeout(() => connect(true), delay);
      delay = Math.min(delay * 2, 10000);
      refresh();
    });
  }
  connect(false);
  return () => {
    stopped = true;
    clearTimeout(retry);
    socket.destroy();
  };
}
