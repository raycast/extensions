import type { RunRecord } from "../lib/background";
import { answerPath } from "../lib/history";
import { readHead, readText } from "../lib/loaders";
import { RUNS_DIR } from "./background";

// How the Fabric Runs menu and widget read a run's answer: only its head to draw, all of it when asked for.

/** The start of a finished run's answer; empty or undefined when it has none. */
export function answerHead(r: RunRecord): string | undefined {
  const path = r.status === "done" ? answerPath(RUNS_DIR, r) : undefined;
  return path ? readHead(path) : undefined;
}

/** The whole answer; throws when it is empty or gone. */
export function answerOf(r: RunRecord): string {
  const path = answerPath(RUNS_DIR, r);
  const answer = path && readText(path);
  if (!answer) throw new Error("it's empty or gone");
  return answer;
}
