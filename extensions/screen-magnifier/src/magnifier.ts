import { environment, getPreferenceValues } from "@raycast/api";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { launchMagnifier } from "swift:../swift";

const PID_FILE = path.join(environment.supportPath, "magnifier.pid");
const ZOOM_FILE = path.join(environment.supportPath, "zoom");
export const HISTORY_FILE = path.join(environment.supportPath, "recent-colors.json");

export type StartResult = "started" | "no-permission" | "failed";

function savedZoom(): string | undefined {
  try {
    const zoom = fs.readFileSync(ZOOM_FILE, "utf8").trim();
    return Number(zoom) > 0 ? zoom : undefined;
  } catch {
    return undefined;
  }
}

export function runningPid(): number | undefined {
  try {
    const pid = Number(fs.readFileSync(PID_FILE, "utf8"));
    process.kill(pid, 0);
    // Guard against the pid having been reused by an unrelated process. The helper's
    // file name depends on the build ("swift" in Raycast), so match the lens subcommand.
    const args = execFileSync("ps", ["-p", String(pid), "-o", "args="], { encoding: "utf8" });
    return args.includes(" runMagnifier ") ? pid : undefined;
  } catch {
    return undefined;
  }
}

// Color Format presets as templates for the helper; placeholders are listed in swift/Sources/MagnifierHelper/Color.swift.
export const COLOR_TEMPLATES: Record<string, string> = {
  hex: "#{HEX}",
  "hex-bare": "{HEX}",
  rgb: "rgb({r}, {g}, {b})",
  "rgb-space": "rgb({r} {g} {b})",
  "rgb-commas": "{r}, {g}, {b}",
  "rgb-bare": "{r} {g} {b}",
  hsl: "hsl({h}, {s}%, {l}%)",
  "hsl-space": "hsl({h} {s}% {l}%)",
  "hsl-bare": "{h} {s}% {l}%",
  oklch: "oklch({L%} {C} {H})",
  "oklch-number": "oklch({L} {C} {H})",
  oklab: "oklab({L%} {okA} {okB})",
  hsb: "{hb}° {sb}% {bb}%",
  p3: "color(display-p3 {p3r} {p3g} {p3b})",
};

// A filled-in custom format overrides the Color Format dropdown.
export function colorTemplate(prefs: Preferences): string {
  return prefs.customColorFormat?.trim() || COLOR_TEMPLATES[prefs.colorFormat] || COLOR_TEMPLATES.hex;
}

// Border values look like "white-2" (color-thickness) or "none".
function borderArgs(border: string): string[] {
  const [color, width] = border.split("-");
  return width ? ["--border", width, "--border-color", color] : ["--border", "0"];
}

export async function startMagnifier(): Promise<StartResult> {
  const prefs = getPreferenceValues<Preferences>();
  const zoom = (prefs.rememberZoom && savedZoom()) || prefs.zoom;
  const args = [
    "--zoom",
    zoom,
    "--size",
    prefs.size,
    "--shape",
    prefs.shape,
    ...borderArgs(prefs.border),
    "--marker",
    prefs.marker,
    "--close-key",
    prefs.closeKey,
    "--zoom-keys",
    prefs.zoomKeys,
    "--copy-key",
    prefs.copyKey,
    "--color-template",
    colorTemplate(prefs),
    "--history-file",
    HISTORY_FILE,
  ];
  if (prefs.copyColor) args.push("--copy");
  if (prefs.readout) args.push("--readout");
  if (!prefs.shadow) args.push("--no-shadow");
  if (prefs.smooth) args.push("--smooth");
  if (prefs.rememberZoom) args.push("--zoom-file", ZOOM_FILE);

  fs.mkdirSync(environment.supportPath, { recursive: true });

  const { status, pid } = await launchMagnifier(args);
  if (status !== "started") return status === "no-permission" ? "no-permission" : "failed";

  fs.writeFileSync(PID_FILE, String(pid));
  return "started";
}

export function stopMagnifier(pid: number) {
  process.kill(pid, "SIGTERM");
  fs.rmSync(PID_FILE, { force: true });
}

export const PERMISSION_MESSAGE =
  "Allow Raycast in System Settings → Privacy & Security → Screen Recording, then retry";
