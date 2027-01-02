import { join } from "node:path";
import { type Application, closeMainWindow, getApplications, open, PopToRootType, showHUD } from "@raycast/api";
import { describeHandOff } from "./describe.ts";
import type { Target } from "./targets.ts";
import { convertURL, openURL } from "./urls.ts";
import type { Selection } from "./videos.ts";

export const downloadURL = "https://github.com/yosofbadr/tinyclip/releases/latest";

export const notInstalled = {
  title: "TinyClip isn't installed",
  message: "This extension needs the free TinyClip app. Download it, then try again.",
};

// Popping to root makes the next launch read the Finder selection again.
const closing = { clearRootSearch: true, popToRootType: PopToRootType.Immediate };

export async function findTinyClip(): Promise<Application | undefined> {
  const applications = await getApplications();
  return applications.find((application) => application.bundleId === "com.yosofbadr.tinyclip");
}

export function helperPath(tinyclip: Application): string {
  return join(tinyclip.path, "Contents/Helpers/tinyclip");
}

export async function convert(tinyclip: Application, selection: Selection, target: Target): Promise<void> {
  await open(convertURL(selection.videos, target), tinyclip);
  await showHUD(describeHandOff(selection, target), closing);
}

export async function openChooser(tinyclip: Application, selection: Selection): Promise<void> {
  await open(openURL(selection.videos), tinyclip);
  await closeMainWindow(closing);
}
