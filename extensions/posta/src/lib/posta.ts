import { getApplications, open, showToast, Toast } from "@raycast/api";
import { execFile } from "child_process";
import { join } from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export const POSTA_BUNDLE_ID = "com.tarikkavaz.Posta";
// posta://open and posta://compose first shipped in Posta 0.2.6.
export const MIN_POSTA_VERSION = "0.2.6";

type InstalledPosta = { path: string; version: string };

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((part) => parseInt(part, 10) || 0);
  const pb = b.split(".").map((part) => parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function findPosta(): Promise<InstalledPosta | undefined> {
  const copies = (await getApplications()).filter((app) => app.bundleId === POSTA_BUNDLE_ID);
  if (copies.length === 0) return undefined;
  // Prefer the installed app over build products that Spotlight also finds.
  const app =
    copies.find((c) => c.path.replace(/\/$/, "") === "/Applications/Posta.app") ??
    // Only a top-level Applications folder: Xcode archives also contain ".../Products/Applications/Posta.app".
    copies.find((c) => /^(\/Users\/[^/]+)?\/Applications\/[^/]+\.app\/?$/.test(c.path)) ??
    copies[0];
  const { stdout } = await execFileAsync("/usr/bin/plutil", [
    "-extract",
    "CFBundleShortVersionString",
    "raw",
    "-o",
    "-",
    join(app.path, "Contents", "Info.plist"),
  ]);
  return { path: app.path, version: stdout.trim() };
}

async function checkPosta(): Promise<InstalledPosta | undefined> {
  let posta: InstalledPosta | undefined;
  try {
    posta = await findPosta();
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not read Posta's version",
      message: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
  if (!posta) {
    await showToast({ style: Toast.Style.Failure, title: "Posta is not installed" });
    return undefined;
  }
  if (compareVersions(posta.version, MIN_POSTA_VERSION) < 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: `Posta ${MIN_POSTA_VERSION} or later needed`,
      message: `Installed: ${posta.version}`,
    });
    return undefined;
  }
  return posta;
}

async function openPostaURL(url: string): Promise<boolean> {
  if (!(await checkPosta())) return false;
  try {
    await open(url);
    return true;
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Posta",
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

export function openMessage(messageId: string): Promise<boolean> {
  return openPostaURL(`posta://open/${encodeURIComponent(messageId)}`);
}

export type ComposeFields = { to?: string; cc?: string; bcc?: string; subject?: string; body?: string };

export function composeMail(fields: ComposeFields = {}): Promise<boolean> {
  // Percent-encode by hand: URLSearchParams turns spaces into "+".
  const query = Object.entries(fields)
    .filter(([, value]) => value && value.trim() !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent((value as string).trim())}`)
    .join("&");
  return openPostaURL(query ? `posta://compose?${query}` : "posta://compose");
}

export async function openPostaApp(): Promise<void> {
  try {
    const posta = await findPosta();
    if (!posta) {
      await showToast({ style: Toast.Style.Failure, title: "Posta is not installed" });
      return;
    }
    await open(posta.path);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Posta",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
