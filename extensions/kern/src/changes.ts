// Kern's widgets run on their own in Raycast, beside each other and beside the commands, with nothing in memory shared. A
// change made in one reaches the others through a small file in the extension's support folder: tick a task in the Today
// widget and the ring in Left Today next to it moves too.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, watch, writeFileSync } from "node:fs";
import { join } from "node:path";

import { environment } from "@raycast/api";

const NAME = "last-change";
/** This run: what it changed itself it reloads itself. */
const me = randomUUID();

const file = () => join(environment.supportPath, NAME);

/** Says something changed in Kern, or in who is signed in. Never fails: a widget that misses it loads at its next showing. */
export function announceChange(): void {
  try {
    mkdirSync(environment.supportPath, { recursive: true });
    writeFileSync(file(), `${me} ${Date.now()}`);
  } catch {
    // the widgets load again the next time Raycast shows them
  }
}

/** Runs `then` when another widget or command announced a change; returns how to stop listening. */
export function onChange(then: () => void): () => void {
  let seen = "";
  try {
    mkdirSync(environment.supportPath, { recursive: true });
    const watcher = watch(environment.supportPath, { persistent: false }, (_event, name) => {
      if (name !== NAME) return;
      let change: string;
      try {
        change = readFileSync(file(), "utf8");
      } catch {
        return;
      }
      // macOS may report one write twice, the first time before the words are in
      if (!change || change === seen || change.startsWith(me)) return;
      seen = change;
      then();
    });
    watcher.on("error", () => watcher.close());
    return () => watcher.close();
  } catch {
    return () => undefined;
  }
}
