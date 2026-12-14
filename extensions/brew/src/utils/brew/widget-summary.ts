/**
 * What the Homebrew widget shows, derived from `brew outdated --json=v2` and
 * `brew services list --json`. Pure, so the counts can be tested without brew.
 */

import type { OutdatedResults } from "../types";
import { brewServiceIsRunning, type Service } from "./services";

export interface BrewWidgetSummary {
  /** Every outdated formula Show Upgrades lists, pinned ones included. */
  formulae: number;
  pinnedFormulae: number;
  /** Every outdated cask Show Upgrades lists, pinned ones included. */
  casks: number;
  pinnedCasks: number;
  /** Absent when the services list could not be read, or no service is installed. */
  services?: { running: number; total: number };
  /** When the data was read, in milliseconds since the epoch. */
  checkedAt: number;
}

export function summarizeBrew(
  outdated: OutdatedResults,
  services: Service[] | undefined,
  checkedAt: number,
): BrewWidgetSummary {
  return {
    formulae: outdated.formulae.length,
    pinnedFormulae: outdated.formulae.filter((formula) => formula.pinned).length,
    casks: outdated.casks.length,
    pinnedCasks: outdated.casks.filter((cask) => cask.pinned).length,
    services:
      services && services.length > 0
        ? { running: services.filter(brewServiceIsRunning).length, total: services.length }
        : undefined,
    checkedAt,
  };
}

/** Hover text for an outdated count: how many of them are pinned, if any. */
export function pinnedTooltip(pinned: number): string | undefined {
  return pinned > 0 ? `${pinned} pinned` : undefined;
}
