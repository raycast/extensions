import { existsSync } from "fs";
import type { MonthRender, RenderCell } from "./events";

export interface GridSpec {
  monthKey: string;
  weekNumbers: number[];
  cells: RenderCell[];
}

/** What a draw was asked for. The same months with the same events, scope and appearance give the same key. */
export function drawKey(specs: GridSpec[], scopeArg: string, dark: boolean): string {
  return JSON.stringify([scopeArg, dark, specs]);
}

export interface DrawResult {
  key: string;
  scopeArg: string;
  dark: boolean;
  grids: [monthKey: string, picture: MonthRender][];
  failed: { monthKey: string; error: unknown }[];
}

/** Draws every month. One that can't be drawn is listed in `failed`, and the others are kept. */
export async function drawMonths(
  specs: GridSpec[],
  scopeArg: string,
  dark: boolean,
  draw: (weekNumbers: number[], cells: RenderCell[], dark: boolean) => Promise<MonthRender>,
): Promise<DrawResult> {
  const result: DrawResult = { key: drawKey(specs, scopeArg, dark), scopeArg, dark, grids: [], failed: [] };
  const draws = await Promise.allSettled(specs.map(async (g) => draw(g.weekNumbers, g.cells, dark)));
  draws.forEach((d, i) => {
    const { monthKey } = specs[i];
    if (d.status === "fulfilled") result.grids.push([monthKey, d.value]);
    else result.failed.push({ monthKey, error: d.reason });
  });
  return result;
}

/**
 * Whether a month with no picture is one that couldn't be drawn, rather than one still to come.
 * `result` is from the last draw that finished: after a move or new events it answers for the old
 * ones until the next draw starts, so it counts only if it was for what's wanted now (`wantedKey`).
 */
export function drawFailed(
  monthKey: string,
  wantedKey: string,
  drawing: boolean,
  result: DrawResult | undefined,
): boolean {
  if (drawing || !result || result.key !== wantedKey) return false;
  return result.failed.some((f) => f.monthKey === monthKey);
}

/** Throws unless every picture was written: the helper reports success even when it couldn't save them. */
export function checkWritten(paths: string[]): void {
  const missing = paths.filter((p) => !existsSync(p)).length;
  if (missing > 0) throw new Error(`${missing} of the month's ${paths.length} pictures couldn't be saved`);
}

/**
 * Takes the grid's place in the detail pane. One line, so it fits the markdown box, whose height
 * Raycast fixes (see detail-layout.ts): the rows below stay where they are.
 */
export const DRAW_FAILED_MARKDOWN = "Couldn't draw this month. Press ⌘R to try again.";
