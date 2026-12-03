/**
 * Shared plumbing for every TextArray command: reading the input, running a
 * tool with its saved options, and the small stores (pins, recents, chains).
 *
 * Everything here is local. State lives in Raycast's own LocalStorage, and the
 * tools are the bundled pure functions — nothing is sent anywhere.
 */
import {
  Clipboard,
  Color,
  LocalStorage,
  closeMainWindow,
  getPreferenceValues,
  getSelectedText,
  showHUD,
} from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { catalog, type CatalogOption, type CatalogTool } from "./catalog.gen";

export const SITE = "https://textarray.com";
export const NO_INPUT = "No text. Select text or copy it first.";

export type OptionValues = Record<string, string | number | boolean>;

export interface RunResult {
  output?: string;
  error?: string;
  tally?: string;
}

export interface Chain {
  id: string;
  name: string;
  /** Tool slugs, run in order: each step's output is the next step's input. */
  steps: string[];
}

/**
 * `text` in a fenced block longer than any backtick run inside it, so neither
 * output nor an error message — which can echo a fragment of the input — is
 * ever read as Markdown (a stray image link would be fetched by `Detail`). A
 * loop, not `Math.max(...runs)`: a large code-like output has more backtick
 * runs than a call can take arguments.
 */
export function fenced(text: string): string {
  let longest = 0;
  let run = 0;
  for (const ch of text) {
    run = ch === "`" ? run + 1 : 0;
    if (run > longest) longest = run;
  }
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${text}\n${fence}`;
}

/** UTF-8 → base64url, no padding — mirrors src/lib/share.ts encodeBase64Url. */
function encodeBase64Url(text: string): string {
  return Buffer.from(text, "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** The tool's page with the input preloaded via the local-only #s= fragment. */
export function toolUrl(tool: CatalogTool, input: string): string {
  const base = `${SITE}/${tool.slug}`;
  if (!input) return base;
  return `${base}#s=${encodeBase64Url(JSON.stringify({ input }))}`;
}

/** The site's glyph for the tool, repainted in the theme's text colour. */
export function toolIcon(tool: CatalogTool) {
  return { source: tool.icon, tintColor: Color.PrimaryText };
}

export function toolBySlug(slug: string): CatalogTool | undefined {
  return catalog.find((t) => t.slug === slug);
}

/** Selected text, falling back to the clipboard. Empty string when neither. */
export async function readInput(): Promise<string> {
  try {
    const sel = await getSelectedText();
    if (sel) return sel;
  } catch {
    // no selection, or the frontmost app doesn't expose one — fall through
  }
  try {
    const clip = await Clipboard.readText();
    if (clip) return clip;
  } catch {
    // clipboard unavailable
  }
  return "";
}

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): Promise<void> {
  return LocalStorage.setItem(key, JSON.stringify(value));
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((s): s is string => typeof s === "string")
    : [];
}

export async function readPinned(): Promise<string[]> {
  return stringList(await readJson<unknown>("pinned", []));
}

export function writePinned(slugs: string[]): Promise<void> {
  return writeJson("pinned", slugs);
}

const RECENTS_MAX = 8;

export async function readRecents(): Promise<string[]> {
  return stringList(await readJson<unknown>("recents", []));
}

/** Moves the slug to the front of the recents list; call after a tool really ran. */
export async function pushRecent(slug: string): Promise<string[]> {
  const next = [slug, ...(await readRecents()).filter((s) => s !== slug)].slice(
    0,
    RECENTS_MAX,
  );
  await writeJson("recents", next);
  return next;
}

export async function readChains(): Promise<Chain[]> {
  const raw = await readJson<unknown>("chains", []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (c): c is Chain =>
      typeof c === "object" &&
      c !== null &&
      typeof (c as Chain).id === "string" &&
      typeof (c as Chain).name === "string" &&
      Array.isArray((c as Chain).steps),
  );
}

export function writeChains(chains: Chain[]): Promise<void> {
  return writeJson("chains", chains);
}

/* ------------------------------------------------------------------ */
/* Options                                                             */
/* ------------------------------------------------------------------ */

export function defaultOptions(tool: CatalogTool): OptionValues {
  const values: OptionValues = {};
  for (const o of tool.options) values[o.key] = o.default;
  return values;
}

/** A stored value, kept only if it is still valid for the option's kind. */
function coerce(
  option: CatalogOption,
  value: unknown,
): string | number | boolean | undefined {
  switch (option.kind) {
    case "checkbox":
      return typeof value === "boolean" ? value : undefined;
    case "select":
      return typeof value === "string" &&
        option.choices.some((c) => c.value === value)
        ? value
        : undefined;
    case "number":
    case "range":
      return typeof value === "number" && Number.isFinite(value)
        ? value
        : undefined;
    case "text":
      return typeof value === "string" ? value : undefined;
  }
}

/** The tool's defaults, overlaid with whatever the user saved for it. */
export async function readOptions(tool: CatalogTool): Promise<OptionValues> {
  const values = defaultOptions(tool);
  if (tool.options.length === 0) return values;
  const stored = await readJson<Record<string, unknown>>(
    `options:${tool.slug}`,
    {},
  );
  for (const o of tool.options) {
    const v = coerce(o, stored[o.key]);
    if (v !== undefined) values[o.key] = v;
  }
  return values;
}

/**
 * Saves the options. Secret fields (keys, passphrases) are saved too: the site
 * keeps them out of localStorage, but a Raycast command has no page to type
 * them into again, and Raycast's LocalStorage is encrypted and never leaves
 * the Mac.
 */
export async function writeOptions(
  tool: CatalogTool,
  values: OptionValues,
): Promise<void> {
  const saved: OptionValues = {};
  for (const o of tool.options) {
    saved[o.key] = values[o.key] ?? o.default;
  }
  await writeJson(`options:${tool.slug}`, saved);
}

export function resetOptions(tool: CatalogTool): Promise<void> {
  return LocalStorage.removeItem(`options:${tool.slug}`);
}

/* ------------------------------------------------------------------ */
/* Running                                                             */
/* ------------------------------------------------------------------ */

export async function runTool(
  tool: CatalogTool,
  input: string,
  options?: OptionValues,
): Promise<RunResult> {
  try {
    const res = await tool.run(input, options ?? (await readOptions(tool)), {
      locale: "en",
    });
    if (res.error) return { error: res.error };
    return {
      output: res.output,
      tally: res.tally.map((p) => p.text).join(" · "),
    };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "The tool failed to run.",
    };
  }
}

/** Runs the chain's tools in order. Stops at the first step that fails. */
export async function runChain(
  chain: Chain,
  input: string,
): Promise<RunResult> {
  const tools = chain.steps.map((slug) => toolBySlug(slug));
  if (tools.length === 0) return { error: "This chain has no steps." };
  let text = input;
  for (const [i, tool] of tools.entries()) {
    if (!tool) {
      return { error: `Step ${i + 1} is no longer in the catalog.` };
    }
    if (tool.mode === "transform" && !text) {
      return { error: i === 0 ? NO_INPUT : `${tool.name} got no text.` };
    }
    const res = await runTool(tool, text);
    if (res.error) return { error: `${tool.name}: ${res.error}` };
    text = res.output ?? "";
  }
  return {
    output: text,
    tally: `${tools.length} step${tools.length === 1 ? "" : "s"}`,
  };
}

/* ------------------------------------------------------------------ */
/* Deeplinks and no-view commands                                      */
/* ------------------------------------------------------------------ */

/**
 * A raycast:// link to the Transform Selection command with the target filled
 * in — drop it into a Quicklink to give any tool or chain its own hotkey.
 */
export function targetDeeplink(target: string): string {
  return createDeeplink({
    command: "transform-selection",
    arguments: { tool: target },
  });
}

/**
 * Pastes or copies, then closes Raycast. `mode` is what the caller asked for;
 * left out, the extension preference decides — which is what the no-window
 * commands do. An explicit "Paste" action in a view always pastes.
 */
export async function deliver(
  output: string,
  note: string,
  options: { mode?: "paste" | "copy"; concealed?: boolean } = {},
): Promise<void> {
  const mode = options.mode ?? getPreferenceValues<Preferences>().outputAction;
  if (mode === "copy") {
    await Clipboard.copy(output, { concealed: options.concealed });
    await closeMainWindow();
    await showHUD(note ? `Copied · ${note}` : "Copied");
    return;
  }
  await Clipboard.paste(output);
  await closeMainWindow();
  await showHUD(note ? `Pasted · ${note}` : "Pasted");
}

/**
 * Runs a no-window command body inside one error boundary, so a failed storage
 * or clipboard call ends in a message instead of a silent exit.
 */
export async function guarded(body: () => Promise<void>): Promise<void> {
  try {
    await body();
  } catch (e) {
    await showHUD(
      e instanceof Error && e.message
        ? `TextArray failed: ${e.message}`
        : "TextArray failed. Try again.",
    );
  }
}

/** Generators whose output is a secret and must stay out of Clipboard History. */
const SECRET_GENERATORS = new Set(["password-generator"]);

/** Runs a generator on its saved options and delivers the output. */
export function runGenerator(slug: string): Promise<void> {
  return guarded(() => generate(slug));
}

async function generate(slug: string): Promise<void> {
  const tool = toolBySlug(slug);
  if (!tool) {
    await showHUD(`Tool "${slug}" is not in the catalog`);
    return;
  }
  const res = await runTool(tool, "");
  if (res.error || res.output === undefined) {
    await showHUD(res.error ?? "The tool failed to run.");
    return;
  }
  await pushRecent(slug);
  await deliver(res.output, res.tally ?? "", {
    concealed: SECRET_GENERATORS.has(slug),
  });
}

/** A tool whose slug or name is the (lowercased) query. */
export function findTool(q: string): CatalogTool | undefined {
  return (
    catalog.find((t) => t.slug === q) ??
    catalog.find((t) => t.name.toLowerCase() === q)
  );
}

/** Matches a typed name against tools (slug or name) and chains (name). */
export function findTarget(
  query: string,
  chains: Chain[],
): { tool?: CatalogTool; chain?: Chain } | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  // Tools win: a Quicklink copied from a tool must keep running that tool,
  // whatever the user later names a chain. ChainForm rejects such names too.
  const tool = findTool(q);
  if (tool) return { tool };
  const chain = chains.find((c) => c.name.toLowerCase() === q);
  return chain ? { chain } : undefined;
}
