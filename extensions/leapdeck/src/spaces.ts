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
/** Leapdeck answers as soon as it is asked, so one that has said nothing by now is not going to. */
const ANSWER_MS = 2000;

/**
 * Calls back with the Spaces now and at every change, or with null while Leapdeck is not there to ask: not running, not
 * answering, or a version from before it listed its Spaces. Keeps trying until the function it returns is called.
 */
export function watchSpaces(
  onChange: (listing: Listing | null) => void,
  path = SOCKET_PATH,
  answerMs = ANSWER_MS,
): () => void {
  let stopped = false;
  let retry: NodeJS.Timeout | undefined;
  let silence: NodeJS.Timeout | undefined;
  let hangUp = () => {};

  const open = () => {
    const socket = connect(path);
    hangUp = () => socket.destroy();
    socket.setEncoding("utf8");
    let held = "";
    // The socket stays open: a late answer is still an answer.
    silence = setTimeout(() => onChange(null), answerMs);
    socket.on("data", (text: string) => {
      const lines = (held + text).split("\n");
      held = lines.pop() ?? "";
      // Only the last one is still true.
      const listing = lines.length > 0 ? parse(lines[lines.length - 1]) : undefined;
      if (!listing || stopped) return;
      clearTimeout(silence);
      onChange(listing);
    });
    // "close" follows, and says the same.
    socket.on("error", () => {});
    socket.on("close", () => {
      clearTimeout(silence);
      if (stopped) return;
      onChange(null);
      retry = setTimeout(open, RETRY_MS);
    });
  };
  open();

  return () => {
    stopped = true;
    clearTimeout(retry);
    clearTimeout(silence);
    hangUp();
  };
}

function parse(line: string): Listing | undefined {
  try {
    const listing = JSON.parse(line);
    if (!Array.isArray(listing.spaces) || !Array.isArray(listing.displays)) return undefined;
    // One entry that is not what it should be costs that entry, not the list.
    return { ...listing, spaces: listing.spaces.filter(isSpace), displays: listing.displays.filter(isDisplay) };
  } catch {
    return undefined;
  }
}

function isSpace(one: Partial<Space> | null): one is Space {
  return (
    Number.isInteger(one?.number) &&
    typeof one?.name === "string" &&
    typeof one.macOSName === "string" &&
    typeof one.display === "string"
  );
}

function isDisplay(one: Partial<Display> | null): one is Display {
  return typeof one?.id === "string" && typeof one.name === "string";
}

/**
 * What to call a Space in a link that is kept, such as a quicklink: its name, which follows it when it is moved in
 * Mission Control, or its number when the name would reach another Space or be read as a number. Leapdeck trims what a
 * link says, so a name with a space at either end cannot be reached by it.
 */
export function lastingTarget(space: Space, spaces: Space[]): string {
  const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;
  const reached = spaces.find((s) => same(s.name, space.name)) ?? spaces.find((s) => same(s.macOSName, space.name));
  const plain = space.name === space.name.trim() && !/^\d+$/.test(space.name);
  return plain && reached?.number === space.number ? space.name : String(space.number);
}

/** The Spaces display by display, in Mission Control's order. */
export function byDisplay(listing: Listing): { display: Display; spaces: Space[] }[] {
  return listing.displays
    .map((display) => ({ display, spaces: listing.spaces.filter((space) => space.display === display.id) }))
    .filter(({ spaces }) => spaces.length > 0);
}
