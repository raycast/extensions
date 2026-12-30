import { connect } from "net";
import { homedir } from "os";
import { join } from "path";

/** One Space, as Leapdeck describes it. */
export interface Space {
  /** Counts through every display, and is what `leapdeck://space/N` takes. */
  number: number;
  /** Its place on its own display, 1 for the leftmost. */
  position: number;
  /** The name it was given in Leapdeck, or else macOS's. */
  name: string;
  macOSName: string;
  kind: "desktop" | "fullscreen";
  /** The `id` of the display it is on. */
  display: string;
  /** Whether its display is showing it now. */
  showing: boolean;
  /** The full-screen app, for a Space that is one. */
  app?: string;
  appPath?: string;
}

export interface Display {
  id: string;
  name: string;
  menuBar: boolean;
  showing?: number;
}

export interface Listing {
  /** Whether Leapdeck Pro is on, which switching from another app is part of. */
  pro: boolean;
  displays: Display[];
  spaces: Space[];
}

/** Leapdeck sends a line of JSON here to whoever connects, and another at each change. */
export const SOCKET_PATH = join(homedir(), "Library", "Application Support", "Leapdeck", "spaces.sock");

const RETRY_MS = 1000;

/**
 * Calls back with the Spaces now and at every change, or with null while Leapdeck is not there to ask: not running, or
 * a version from before it listed its Spaces. Keeps trying until the function it returns is called.
 */
export function watchSpaces(onChange: (listing: Listing | null) => void, path = SOCKET_PATH): () => void {
  let stopped = false;
  let retry: NodeJS.Timeout | undefined;
  let hangUp = () => {};

  const open = () => {
    const socket = connect(path);
    hangUp = () => socket.destroy();
    socket.setEncoding("utf8");
    let held = "";
    socket.on("data", (text: string) => {
      const lines = (held + text).split("\n");
      held = lines.pop() ?? "";
      // Only the last one is still true.
      const listing = lines.length > 0 ? parse(lines[lines.length - 1]) : undefined;
      if (listing && !stopped) onChange(listing);
    });
    // "close" follows, and says the same.
    socket.on("error", () => {});
    socket.on("close", () => {
      if (stopped) return;
      onChange(null);
      retry = setTimeout(open, RETRY_MS);
    });
  };
  open();

  return () => {
    stopped = true;
    clearTimeout(retry);
    hangUp();
  };
}

function parse(line: string): Listing | undefined {
  try {
    const listing = JSON.parse(line);
    return Array.isArray(listing.spaces) && Array.isArray(listing.displays) ? listing : undefined;
  } catch {
    return undefined;
  }
}

/**
 * What to call a Space in a link that is kept, such as a quicklink: its name, which follows it when it is moved in
 * Mission Control, or its number when the name would reach another Space or be read as a number.
 */
export function lastingTarget(space: Space, spaces: Space[]): string {
  const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;
  const reached = spaces.find((s) => same(s.name, space.name)) ?? spaces.find((s) => same(s.macOSName, space.name));
  return reached?.number === space.number && !/^\d+$/.test(space.name) ? space.name : String(space.number);
}

/** The Spaces display by display, in Mission Control's order. */
export function byDisplay(listing: Listing): { display: Display; spaces: Space[] }[] {
  return listing.displays
    .map((display) => ({ display, spaces: listing.spaces.filter((space) => space.display === display.id) }))
    .filter(({ spaces }) => spaces.length > 0);
}
