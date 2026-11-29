import { execFile } from "child_process";
import { existsSync } from "fs";
import { homedir } from "os";
import { showFailureToast } from "@raycast/utils";
import { getPreferenceValues, showToast, Toast } from "@raycast/api";

function bin(): string {
  const custom = (getPreferenceValues<{ ardiaPath?: string }>().ardiaPath ?? "").trim();
  if (custom) return custom;
  return (
    [`${homedir()}/.local/bin/ardia`, "/opt/homebrew/bin/ardia", "/usr/local/bin/ardia"].find((p) => existsSync(p)) ??
    "ardia"
  );
}

export function ardia(args: string[], timeout = 60000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      bin(),
      args,
      {
        timeout,
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, PATH: `${process.env.PATH}:${homedir()}/.local/bin:/opt/homebrew/bin:/usr/local/bin` },
      },
      (err, stdout, stderr) => {
        if (err && (err as NodeJS.ErrnoException).code === "ENOENT")
          reject(
            new Error(
              "The ardia CLI was not found. Install Ardia's command line tool or set its path in the extension preferences.",
            ),
          );
        else if (err) reject(new Error((stderr || stdout || err.message).trim()));
        else resolve(stdout);
      },
    );
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function call<T = any>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const out = await ardia(["call", method, "--json", "--params", JSON.stringify(params)]);
  if (!out.trim()) return null as T;
  try {
    return JSON.parse(out) as T;
  } catch {
    return out as T;
  }
}

/** Run an action, toast on success/failure. */
export async function act(title: string, fn: () => Promise<unknown>, onDone?: () => void) {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await fn();
    toast.style = Toast.Style.Success;
    toast.title = `${title} ✓`;
    onDone?.();
  } catch (e) {
    toast.hide();
    await showFailureToast(e, { title: `${title} failed` });
  }
}

export function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function faviconUrl(url: string) {
  return { source: `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(host(url))}` };
}

export type Profile = { id: string; name: string; default?: boolean };

export async function showError(e: unknown, title: string) {
  await showFailureToast(e, { title });
}

export async function openProfileWindow(name: string) {
  const { showHUD } = await import("@raycast/api");
  try {
    const profiles = await call<Profile[]>("profiles.list");
    const q = name.trim().toLowerCase();
    const p =
      profiles.find((x) => x.name.toLowerCase() === q || x.id === name) ??
      profiles.find((x) => x.name.toLowerCase().includes(q));
    if (!p) throw new Error(`No profile matching "${name}"`);
    await call("windows.create", { profile: p.id });
    await showHUD(`New window in ${p.name}`);
  } catch (e) {
    await showFailureToast(e, { title: "Could not open window" });
  }
}
