import { open, showHUD, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import type { Source } from "../cli/documents";
import { oneLine, placeName } from "./format";

export async function ejectVolume({ path, name }: Source): Promise<void> {
  const volume = oneLine(name);
  const toast = await showToast({ style: Toast.Style.Animated, title: `Ejecting ${volume}` });
  try {
    await promisify(execFile)("/usr/sbin/diskutil", ["eject", path]);
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `Could not eject ${volume}`;
    toast.message = ejectFailureReason(error);
    return;
  }
  await showHUD(`Ejected ${volume}`);
}

export function ejectFailureReason(error: unknown): string {
  const output = typeof error === "object" && error !== null ? Object(error) : {};
  const text = oneLine(`${output.stdout ?? ""} ${output.stderr ?? ""}`);
  if (/dissent|in use|busy/i.test(text)) return "Another app is using it. Close its files and try again.";
  return text || "macOS did not give a reason.";
}

export async function openFolder(path: string): Promise<void> {
  if (existsSync(path)) {
    await open(path);
    return;
  }
  await showToast({
    style: Toast.Style.Failure,
    title: "That folder is not available",
    message: `Connect ${placeName(path)} or check that the folder still exists.`,
  });
}
