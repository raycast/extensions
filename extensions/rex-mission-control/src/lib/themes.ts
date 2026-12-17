import { environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { APPS, REX_BUNDLE_ID } from "./rex";

export type Appearance = "light" | "dark";
export type Theme = { id: string; name: string; appearance: Appearance; preview: string };
export type ThemeState = { themes: Theme[]; light?: string; dark?: string };

// Rex's built-in themes, with their colors, ship inside the app
const THEMES_JSON = "Contents/Resources/SuperUI_SuperDesignTokens.bundle/Contents/Resources/themes.json";

type Source = { background: string; foreground: string; cursor?: string; ansi?: string[] };
type Entry = { id?: string; name?: string; appearance?: string; source?: Source };

const isColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{3,8}$/i.test(value);

function previewSvg({ background, foreground, cursor, ansi = [] }: Source) {
  const color = (index: number, fallback: string) => (isColor(ansi[index]) ? ansi[index] : fallback);
  const swatches = [1, 2, 3, 4, 5, 6]
    .map(
      (index, i) =>
        `<rect x="${24 + i * 42}" y="150" width="34" height="26" rx="6" fill="${color(index, foreground)}"/>`,
    )
    .join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200">`,
    `<rect width="300" height="200" rx="16" fill="${background}"/>`,
    `<rect x="24" y="28" width="14" height="10" rx="3" fill="${color(2, foreground)}"/>`,
    `<rect x="46" y="28" width="96" height="10" rx="5" fill="${foreground}"/>`,
    `<rect x="150" y="28" width="8" height="12" fill="${isColor(cursor) ? cursor : foreground}"/>`,
    `<rect x="24" y="54" width="150" height="9" rx="4.5" fill="${foreground}" opacity="0.7"/>`,
    `<rect x="24" y="74" width="210" height="9" rx="4.5" fill="${color(4, foreground)}" opacity="0.9"/>`,
    `<rect x="24" y="94" width="120" height="9" rx="4.5" fill="${color(3, foreground)}" opacity="0.9"/>`,
    `<rect x="24" y="114" width="180" height="9" rx="4.5" fill="${foreground}" opacity="0.45"/>`,
    swatches,
    `</svg>`,
  ].join("");
}

// A value Rex or macOS hasn't saved reads as undefined: the default applies
async function readDefault(domain: string, key: string) {
  try {
    const { stdout } = await promisify(execFile)("/usr/bin/defaults", ["read", domain, key]);
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

const currentTheme = (appearance: Appearance) =>
  readDefault(REX_BUNDLE_ID, appearance === "light" ? "Workspace.lightThemeID" : "Workspace.darkThemeID");

// The appearance Rex shows now: its own Color Scheme setting, or else the system's
export async function currentMode(): Promise<Appearance> {
  const scheme = (await readDefault(REX_BUNDLE_ID, "Workspace.appearance"))?.toLowerCase();
  if (scheme === "light" || scheme === "dark") return scheme;
  return (await readDefault("-g", "AppleInterfaceStyle")) === "Dark" ? "dark" : "light";
}

/** Rex's built-in themes with a preview of each, and the ones in use */
export async function loadThemes(): Promise<ThemeState> {
  const app = APPS.find((path) => existsSync(join(path, THEMES_JSON)));
  if (!app) throw new Error("Couldn't find Rex's themes. Is Rex installed?");
  const entries = JSON.parse(await readFile(join(app, THEMES_JSON), "utf8")) as Entry[];
  const dir = join(environment.supportPath, "theme-previews");
  await mkdir(dir, { recursive: true });

  const themes = await Promise.all(
    entries
      .filter(
        (e): e is Required<Entry> =>
          !!e.id && !!e.name && isColor(e.source?.background) && isColor(e.source?.foreground),
      )
      .map(async ({ id, name, appearance, source }) => {
        const preview = join(dir, `${id.replace(/[^a-z0-9-]/gi, "_")}.svg`);
        await writeFile(preview, previewSvg(source));
        return { id, name, appearance: appearance === "light" ? "light" : "dark", preview } as Theme;
      }),
  );
  const [light, dark] = await Promise.all([currentTheme("light"), currentTheme("dark")]);
  return { themes: themes.sort((a, b) => a.name.localeCompare(b.name)), light, dark };
}
