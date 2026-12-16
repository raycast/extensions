/**
 * What the Homebrew widget shows, derived from `brew outdated --json=v2` and
 * `brew services list --json`. Pure, so the counts can be tested without brew.
 */

import type { OutdatedResults } from "../types";
import { formatCount } from "../text";
import { brewServiceIsRunning, type Service } from "./services";

/**
 * Environment for the widget's brew reads. `brew outdated` runs `brew update`
 * first once Homebrew's auto-update interval has passed, which uses the network
 * and changes the taps. Each read would also send Homebrew an analytics event.
 */
export const WIDGET_BREW_ENV = { HOMEBREW_NO_AUTO_UPDATE: "1", HOMEBREW_NO_ANALYTICS: "1" } as const;

/** A summary this recent is shown again instead of starting brew. */
export const WIDGET_FRESH_FOR_MS = 5 * 60_000;

export interface BrewWidgetSummary {
  /** Every outdated formula Show Upgrades lists, pinned ones included. */
  formulae: number;
  pinnedFormulae: number;
  /** Every outdated cask Show Upgrades lists, pinned ones included. */
  casks: number;
  pinnedCasks: number;
  /** Absent when no service is installed, or the list could not be read and no earlier count is known. */
  services?: { running: number; total: number };
  /** Set when the services list could not be read: when the count kept in `services` was read. */
  servicesCheckedAt?: number;
  /** When the read started, in milliseconds since the epoch. */
  checkedAt: number;
}

/** The last summary read, with the settings it was read with. */
export interface SavedBrewWidgetSummary {
  greedy: boolean;
  /** The Custom Brew Path preference, empty for the default installation. */
  brewPath: string;
  /** False when the next card must read again: part of the read failed, or a command was opened from the card. */
  reusable: boolean;
  summary: BrewWidgetSummary;
}

/**
 * @param services - `undefined` when the list could not be read; the count from
 * `previous` is then kept, with the time it was read.
 */
export function summarizeBrew(
  outdated: OutdatedResults,
  services: Service[] | undefined,
  checkedAt: number,
  previous?: BrewWidgetSummary,
): BrewWidgetSummary {
  const keepPrevious = !services && previous?.services !== undefined;
  return {
    formulae: outdated.formulae.length,
    pinnedFormulae: outdated.formulae.filter((formula) => formula.pinned).length,
    casks: outdated.casks.length,
    pinnedCasks: outdated.casks.filter((cask) => cask.pinned).length,
    services: keepPrevious
      ? previous.services
      : services && services.length > 0
        ? { running: services.filter(brewServiceIsRunning).length, total: services.length }
        : undefined,
    ...(keepPrevious && { servicesCheckedAt: previous.servicesCheckedAt ?? previous.checkedAt }),
    checkedAt,
  };
}

/** Hover text for an outdated count: how many of them are pinned, if any. */
export function pinnedTooltip(pinned: number): string | undefined {
  return pinned > 0 ? `${pinned} pinned` : undefined;
}

/** Hover text for the total: the split by kind, and the pinned count if any. */
export function packagesTooltip(summary: BrewWidgetSummary): string {
  return [
    formatCount(summary.formulae, "formula", "formulae"),
    formatCount(summary.casks, "cask"),
    pinnedTooltip(summary.pinnedFormulae + summary.pinnedCasks),
  ]
    .filter(Boolean)
    .join(" · ");
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** Reads a saved summary back; anything unreadable counts as none. */
export function parseSavedSummary(raw: string | undefined): SavedBrewWidgetSummary | undefined {
  if (!raw) return undefined;
  try {
    const saved = JSON.parse(raw) as SavedBrewWidgetSummary;
    const summary = saved?.summary;
    const counts = [
      summary?.formulae,
      summary?.pinnedFormulae,
      summary?.casks,
      summary?.pinnedCasks,
      summary?.checkedAt,
    ];
    const services = summary?.services;
    const servicesValid = services === undefined || (isCount(services?.running) && isCount(services?.total));
    const settingsValid =
      typeof saved?.greedy === "boolean" && typeof saved?.brewPath === "string" && typeof saved?.reusable === "boolean";
    return settingsValid && counts.every(isCount) && servicesValid ? saved : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether the saved summary can be shown again without starting brew: read in
 * full less than five minutes ago, with the same greedy setting and Homebrew
 * installation, and nothing changed by this extension since the read started.
 * A command that runs in a terminal is not noticed.
 */
export function isSummaryFresh(
  saved: SavedBrewWidgetSummary | undefined,
  context: { now: number; greedy: boolean; brewPath: string; homebrewChangedAt?: number },
): saved is SavedBrewWidgetSummary {
  if (!saved?.reusable) return false;
  if (saved.greedy !== context.greedy || saved.brewPath !== context.brewPath) return false;
  if (context.homebrewChangedAt !== undefined && context.homebrewChangedAt >= saved.summary.checkedAt) return false;
  const age = context.now - saved.summary.checkedAt;
  return age >= 0 && age < WIDGET_FRESH_FOR_MS;
}

/**
 * A read stopped by its timeout rejects with an `AbortError`, which
 * `useCachedPromise` takes for a cancellation and drops, leaving the card
 * loading. Give it a name that reads as the failure it is.
 */
export function readFailure(error: unknown, signal: AbortSignal): unknown {
  return signal.aborted ? new Error("Homebrew took too long to answer", { cause: error }) : error;
}
