import { closeMainWindow, open, showHUD } from "@raycast/api";
import { runVitals, showFailure, vitalsPath } from "./vitals";

/** Opens one of Vitals' own views, and says so in a toast if Vitals isn't there to open. */
export async function openInVitals(url: string, failed: string) {
  try {
    vitalsPath();
    await closeMainWindow();
    await open(url);
  } catch (error) {
    await showFailure(error, failed);
  }
}

/** Runs one of Vitals' own settings at the person's word and says in a HUD what changed. */
export async function quick(args: string[], done: string, failed: string) {
  try {
    await runVitals(args);
    await showHUD(done);
  } catch (error) {
    await showFailure(error, failed);
  }
}

/** Minutes typed as an argument, within what Vitals takes; the default when left empty. */
export function minutes(text: string | undefined, fallback: number, max: number): number | undefined {
  if (!text?.trim()) return fallback;
  const value = Number.parseInt(text, 10);
  return Number.isFinite(value) && value >= 1 && value <= max ? value : undefined;
}
