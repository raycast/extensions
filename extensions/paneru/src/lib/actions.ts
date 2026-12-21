import manifest from "../../package.json";
import catalog from "./catalog.json";
export interface Control {
  id: string;
  binding: string;
  title: string;
  description: string;
  group: string;
  args: string[];
  parameter?: string;
}
export const actions: Control[] = catalog;
const published = new Set(manifest.commands.map((command) => command.name));
export const standaloneActions = actions.filter(
  (action) => !action.parameter && published.has(action.id),
);
export function commandArgs(action: Control, target?: string): string[] {
  if (!action.parameter) return [...action.args];
  const value = target?.trim() ?? "";
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 4294967295) {
    throw new Error(
      `${action.parameter} must be a whole number between 1 and 4294967295.`,
    );
  }
  return [...action.args, value];
}
