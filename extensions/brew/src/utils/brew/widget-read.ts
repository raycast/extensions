/**
 * The Homebrew widget's read: `brew outdated` and `brew services list` under
 * one timeout.
 */

import { brewFetchOutdated } from "./fetch";
import { brewFetchServices } from "./services";
import { readFailure, summarizeBrew, WIDGET_BREW_ENV, type BrewWidgetSummary } from "./widget-summary";

// A widget run stops after 30 seconds; both reads take a few seconds.
const READ_TIMEOUT_MS = 20_000;

export interface BrewWidgetRead {
  summary: BrewWidgetSummary;
  /** Both lists were read. An incomplete summary must not be reused by the next card. */
  complete: boolean;
}

/**
 * @param options.previous - The last saved summary of the same installation. Its
 * services count is kept, marked as old, when only the services list fails.
 */
export async function readBrewSummary(options: {
  greedy: boolean;
  startedAt: number;
  previous?: BrewWidgetSummary;
  timeoutMs?: number;
}): Promise<BrewWidgetRead> {
  const timeout = AbortSignal.timeout(options.timeoutMs ?? READ_TIMEOUT_MS);
  const stop = new AbortController();
  const signal = AbortSignal.any([timeout, stop.signal]);
  try {
    const [outdated, services] = await Promise.all([
      brewFetchOutdated(options.greedy, signal, true, WIDGET_BREW_ENV),
      // The upgrade counts still help when only the services list fails.
      brewFetchServices(signal, WIDGET_BREW_ENV).catch(() => undefined),
    ]);
    // Dated from the start of the read: a change that finishes while the reads
    // run is then later than the summary, and the next card reads again.
    const summary = summarizeBrew(outdated, services, options.startedAt, options.previous);
    return { summary, complete: services !== undefined };
  } catch (error) {
    // Only the timeout counts as one; the abort below is ours.
    const failure = readFailure(error, timeout);
    stop.abort(); // don't leave the services list running
    throw failure;
  }
}
