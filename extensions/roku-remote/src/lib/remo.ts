import { Clipboard, getApplications, open } from "@raycast/api";

const bundleId = "app.remo.roku";

type RemoAction = "play" | "ask" | "paste" | "scene" | "device" | "sleep" | "headphones";

export function remoUrl(action: RemoAction, value: string, channel?: string): string {
  if (!value.trim()) throw new Error("Enter a value to send to Remo.");

  // Remo reads Foundation's decoded path components and decodes the result once more.
  // Encode both layers so literal percent escapes, slashes, and Unicode arrive unchanged.
  const argument = encodeURIComponent(encodeURIComponent(value));
  const query = channel?.trim() ? `?on=${encodeURIComponent(channel.trim())}` : "";
  return `remo://${action}/${argument}${query}`;
}

async function findRemo() {
  const app = (await getApplications()).find((application) => application.bundleId === bundleId);
  if (!app) throw new Error("Install the Remo Mac app to use this command.");
  return app;
}

export async function openRemo() {
  await open((await findRemo()).path);
}

export async function handOffToRemo(action: RemoAction, value: string, channel?: string) {
  const url = remoUrl(action, value, channel);
  await open(url, await findRemo());
}

export async function pasteLinkToTV() {
  const link = (await Clipboard.readText())?.trim();
  if (!link || !URL.canParse(link) || !["https:", "http:"].includes(new URL(link).protocol)) {
    throw new Error("Copy a web link first.");
  }
  await handOffToRemo("paste", link);
}
