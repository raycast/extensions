import os from "node:os";
import { readQueue } from "../lib/library-queue.js";
import { textOfFile } from "../lib/library-text.js";
import { AbortError } from "../lib/run.js";

// The process that reads downloaded files into the library (a worker started with `library <folder>`): see
// library-queue.ts for what waits and who starts it.

export async function runLibrary(root: string): Promise<void> {
  // Nothing waits for it: the computer is for what the person does. What it starts takes the priority over.
  try {
    os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    /* it runs like any other program */
  }
  const stop = new AbortController();
  const end = () => stop.abort(new AbortError());
  process.once("SIGTERM", end);
  process.once("SIGINT", end);
  await readQueue(root, { signal: stop.signal, textOf: (order, o, settings) => textOfFile(order, settings, o) });
}
