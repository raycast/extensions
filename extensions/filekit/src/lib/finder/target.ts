import { runAppleScript } from "../shell/run";
import { FRONT_WINDOW_SCRIPT, resolveTargetFolder, type TargetFolder } from "./context";

export function queryFrontFinderWindow(): Promise<string> {
  return runAppleScript(FRONT_WINDOW_SCRIPT, [], { timeoutMs: 5_000 });
}

export function getTargetFolder(defaultFolder: string): Promise<TargetFolder> {
  return resolveTargetFolder({ defaultFolder, queryFinder: queryFrontFinderWindow });
}
