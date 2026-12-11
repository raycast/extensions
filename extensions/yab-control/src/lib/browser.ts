import { applyAction, ApplyResult, execJson, execText } from "./yab";

/**
 * How many characters of rows one `yab exec` answer may carry. Yab cuts answers at 32,000
 * characters, so pages stop well short of that and the next call continues where this one ended.
 */
const PAGE_BUDGET = 22000;

/** A tab line or address longer than this (a data: URL, say) is cut, and the tab is marked `urlCut`. */
const MAX_LINE_LENGTH = 4000;

/** Titles and folder names are cut at this length. */
const MAX_NAME_LENGTH = 300;

export interface YabTab {
  /** Short id that `tab(id)` takes: the first 8 characters of the native id. */
  shortId: string;
  /** Native id used as a `tab:` target. Empty when Yab doesn't list the tab among the window's tabs. */
  nativeId: string;
  title: string;
  url: string;
  host: string;
  /** "user" for the person's tabs; anything else is a tab an agent opened. */
  owner: string;
  /** What Yab says about the tab in brackets, such as "in every shared-sign-in space". */
  note: string;
  active: boolean;
  pinned: boolean;
  kept: boolean;
  inEverySpace: boolean;
  blank: boolean;
  folder: string;
  lastUsed?: string;
  /** The line was too long to carry whole, so `url` is incomplete. */
  urlCut: boolean;
}

export interface YabSpace {
  id: string;
  name: string;
  active: boolean;
  /** Hex color without the leading #, or empty. */
  color: string;
  separateSignIns: boolean;
}

export interface BrowserState {
  tabs: YabTab[];
  spaces: YabSpace[];
  activeSpaceId: string;
}

export function isAgentTab(tab: YabTab): boolean {
  return tab.owner !== "user";
}

const SPACES_EXPRESSION = `(c.spaces || []).map((s) => ({
  id: s.id,
  name: s.name,
  active: !!s.active,
  color: (s.appearance || {}).color || "",
  separateSignIns: !!s.separateSignIns,
}))`;

/** Yab hands out tab details at most this many at a time, whatever limit is asked for. */
const NATIVE_PAGE_SIZE = 50;

/** Stops reading tab details after this many pages, so a misbehaving answer can't loop forever. */
const MAX_NATIVE_PAGES = 40;

/**
 * `tabs()` lists every tab with its whole title and address; the native context adds the id,
 * pinning, folder and last use, a page at a time. The script joins the two and returns as many
 * rows as fit.
 */
function tabsScript(offset: number): string {
  return `
const all = tabs();
const native = {};
let c = {};
let seen = 0;
for (let page = 0; page < ${MAX_NATIVE_PAGES}; page++) {
  c = native_context({ section: "tabs", limit: ${NATIVE_PAGE_SIZE}, offset: seen });
  const list = c.tabs || [];
  for (const t of list) native[String(t.id).slice(0, 8).toLowerCase()] = t;
  seen += list.length;
  if (!list.length || !c.hasMoreTabs) break;
}
const rows = [];
let size = 0;
let i = ${offset};
for (; i < all.length; i++) {
  const t = all[i];
  const n = native[t.id] || {};
  const line = String(t.line || "");
  const address = String(n.url || "");
  const make = (max) => [
    t.id,
    t.whose,
    line.slice(0, max),
    line.length > max ? 1 : 0,
    n.id || "",
    String(n.title || "").slice(0, ${MAX_NAME_LENGTH}),
    address.slice(0, max),
    n.pinned ? 1 : 0,
    n.kept ? 1 : 0,
    n.active ? 1 : 0,
    n.inEverySpace ? 1 : 0,
    n.blank ? 1 : 0,
    String(n.folderPath || n.folderName || "").slice(0, ${MAX_NAME_LENGTH}),
    n.lastUsed || "",
    address.length > max ? 1 : 0,
  ];
  let row = make(${MAX_LINE_LENGTH});
  let length = JSON.stringify(row).length + 1;
  if (length > ${PAGE_BUDGET}) {
    // Escaping can still swell a row past a whole page; such a tab is listed without its address.
    row = make(0);
    length = JSON.stringify(row).length + 1;
  }
  if (rows.length && size + length > ${PAGE_BUDGET}) break;
  rows.push(row);
  size += length;
}
return JSON.stringify({
  total: all.length,
  next: i,
  activeSpaceId: c.activeSpaceId || "",
  spaces: ${SPACES_EXPRESSION},
  rows,
});`;
}

type TabRow = [
  shortId: string,
  owner: string,
  line: string,
  cut: number,
  nativeId: string,
  nativeTitle: string,
  nativeUrl: string,
  pinned: number,
  kept: number,
  active: number,
  inEverySpace: number,
  blank: number,
  folder: string,
  lastUsed: string,
  nativeUrlCut: number,
];

interface TabsPage {
  total: number;
  next: number;
  activeSpaceId: string;
  spaces: YabSpace[];
  rows: TabRow[];
}

export interface ParsedTabLine {
  note: string;
  title: string;
  url: string;
}

/**
 * Reads one line of `tabs()`, which looks like
 * `5caf821e [user] (in every shared-sign-in space) Academy, https://example.com/path`.
 */
export function parseTabLine(line: string): ParsedTabLine {
  const head = /^\S+ \[[^\]]*\] ?/.exec(line);
  let rest = head ? line.slice(head[0].length) : line;
  let note = "";
  const bracket = /^\((in [^)]*)\) /.exec(rest);
  if (bracket) {
    note = bracket[1];
    rest = rest.slice(bracket[0].length);
  }
  const separator = rest.lastIndexOf(", ");
  if (separator >= 0) {
    const candidate = rest.slice(separator + 2).trim();
    if (/^[a-z][a-z0-9+.-]*:\S*$/i.test(candidate)) {
      return { note, title: rest.slice(0, separator), url: candidate };
    }
  }
  return { note, title: rest, url: "" };
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Turns what was typed into a web address, or nothing when it isn't one. `yab` treats an argument
 * that isn't an address as a task for its agent, so only a real http(s) address is ever passed on.
 */
export function toWebAddress(input: string): string | undefined {
  const text = input.trim();
  if (!text || /\s/.test(text)) return undefined;
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text);
  // A development server on this Mac or the local network rarely speaks https.
  const looksLocal = /^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(text);
  const candidate = hasScheme ? text : `${looksLocal ? "http" : "https"}://${text}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return undefined;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
  const isLocal = url.hostname === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname);
  if (!isLocal && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(url.hostname)) return undefined;
  return url.toString();
}

function toTab(row: TabRow): YabTab {
  const [shortId, owner, line, cut, nativeId, nativeTitle, nativeUrl, pinned, kept, active, inEverySpace, blank] = row;
  const parsed = parseTabLine(line);
  // Yab's own record of the address comes first. The line is the fallback, and once it has been
  // cut, the "address" found in it may be the tail of a long title, so it doesn't name the site.
  const fromLine = !nativeUrl;
  const url = nativeUrl || parsed.url;
  const urlCut = fromLine ? cut === 1 : row[14] === 1;
  return {
    shortId,
    nativeId,
    title: nativeTitle || parsed.title || url || "Untitled",
    url,
    host: fromLine && cut === 1 ? "" : hostOf(url),
    owner,
    note: parsed.note,
    active: active === 1,
    pinned: pinned === 1,
    kept: kept === 1,
    inEverySpace: inEverySpace === 1,
    blank: blank === 1,
    folder: row[12],
    lastUsed: row[13] || undefined,
    urlCut,
  };
}

/** Every tab in the current Yab window, with the window's spaces. */
export async function fetchBrowserState(): Promise<BrowserState> {
  const tabs: YabTab[] = [];
  const seen = new Set<string>();
  let offset = 0;
  let page: TabsPage;
  do {
    page = await execJson<TabsPage>(tabsScript(offset));
    for (const tab of page.rows.map(toTab)) {
      // The tab list can change between pages; a tab that slid into the next page is kept once.
      if (seen.has(tab.shortId)) continue;
      seen.add(tab.shortId);
      tabs.push(tab);
    }
    // A page always carries at least one row, and a row is cut to fit a page, so this only guards
    // against a misbehaving answer.
    if (page.next <= offset) break;
    offset = page.next;
  } while (offset < page.total);
  return { tabs, spaces: page.spaces, activeSpaceId: page.activeSpaceId };
}

export interface SpacesState {
  spaces: YabSpace[];
  activeSpaceId: string;
  visibleTabCount: number;
}

export async function fetchSpaces(): Promise<SpacesState> {
  return execJson<SpacesState>(`
const c = native_context({ section: "tabs", limit: 1 });
return JSON.stringify({
  activeSpaceId: c.activeSpaceId || "",
  visibleTabCount: (c.coverage || {}).visibleTabCount || 0,
  spaces: ${SPACES_EXPRESSION},
});`);
}

/**
 * Brings one of the person's tabs in front of them. A tab another task opened can't be shown from
 * here, because Yab only lets the task that opened a tab show it; use `openInFront` for those.
 */
export function showTab(shortId: string): Promise<string> {
  return execText(`return tab(${JSON.stringify(shortId)}).show();`);
}

/** Opens an address as a new tab of the person's, in front of them. */
export function openInFront(url: string): Promise<string> {
  return execText(`const t = open(${JSON.stringify(url)}); return t.show();`, 45);
}

/** Closes a tab an agent opened. The person's own tabs go through `closeUserTabs` instead. */
export function closeAgentTab(shortId: string): Promise<string> {
  return execText(`return tab(${JSON.stringify(shortId)}).close();`);
}

/**
 * Closes the person's tabs with Yab's own action, which Yab can undo.
 *
 * @param includePinned Pinned and kept tabs are put to sleep in place, as ⌘W does, not removed.
 */
export function closeUserTabs(spaceId: string, nativeIds: string[], includePinned: boolean): Promise<ApplyResult> {
  const args = includePinned ? { tabs: nativeIds, includePinned: true } : { tabs: nativeIds };
  return applyAction("tabs.close", args, `space:${spaceId}`);
}

export function pinTab(nativeId: string, value: boolean): Promise<ApplyResult> {
  return applyAction("tabs.pin", { value }, `tab:${nativeId}`);
}

export function renameTab(nativeId: string, name: string): Promise<ApplyResult> {
  return applyAction("tabs.rename", { name }, `tab:${nativeId}`);
}

export function moveTabsToSpace(spaceId: string, nativeIds: string[]): Promise<ApplyResult> {
  return applyAction("tabs.move", { tabs: nativeIds }, `space:${spaceId}`);
}

export function switchSpace(spaceId: string): Promise<ApplyResult> {
  return applyAction("space.switch", {}, `space:${spaceId}`);
}

export function renameSpace(spaceId: string, name: string): Promise<ApplyResult> {
  return applyAction("space.rename", { name }, `space:${spaceId}`);
}

export function createSpace(name: string, separateSignIns: boolean): Promise<ApplyResult> {
  return applyAction("space.create", { name, separateSignIns });
}

export type SettingKind = "boolean" | "enum" | "number" | "string";

export interface YabSetting {
  id: string;
  title: string;
  value: unknown;
  kind: SettingKind;
  /** Allowed values of an enum setting. */
  options: string[];
  minimum?: number;
  maximum?: number;
  /** `kind:id` the setting belongs to: the app, or one space. */
  target: string;
  /** The page of Yab's Settings window the setting sits on. */
  page: string;
}

interface SettingRow {
  id: string;
  title: string;
  value: unknown;
  schema?: { type?: string; enum?: unknown[]; minimum?: number; maximum?: number };
  target: string;
  page: string;
}

interface SettingsPage {
  total: number;
  next: number;
  rows: SettingRow[];
}

function settingsScript(offset: number): string {
  return `
const c = native_context({ section: "settings", limit: 500, includeCatalog: true });
const pages = {};
for (const s of c.settingsCatalog || []) pages[s.id] = s.page || "";
const all = c.settings || [];
const rows = [];
let size = 0;
let i = ${offset};
for (; i < all.length; i++) {
  const s = all[i];
  const row = {
    id: s.id,
    title: s.title,
    value: s.value,
    schema: s.valueSchema,
    target: s.target ? s.target.kind + ":" + s.target.id : "",
    page: pages[s.id] || "",
  };
  const length = JSON.stringify(row).length + 1;
  if (rows.length && size + length > ${PAGE_BUDGET}) break;
  rows.push(row);
  size += length;
}
return JSON.stringify({ total: all.length, next: i, rows });`;
}

function toSetting(row: SettingRow): YabSetting {
  const schema = row.schema ?? {};
  const options = Array.isArray(schema.enum) ? schema.enum.map(String) : [];
  let kind: SettingKind = "string";
  if (options.length) kind = "enum";
  else if (schema.type === "boolean") kind = "boolean";
  else if (schema.type === "number" || schema.type === "integer") kind = "number";
  return {
    id: row.id,
    title: row.title || row.id,
    value: row.value,
    kind,
    options,
    minimum: schema.minimum,
    maximum: schema.maximum,
    target: row.target,
    page: row.page,
  };
}

/** Every setting Yab lets outside tools read and change, with its current value. */
export async function fetchSettings(): Promise<YabSetting[]> {
  const settings: YabSetting[] = [];
  let offset = 0;
  let page: SettingsPage;
  do {
    page = await execJson<SettingsPage>(settingsScript(offset));
    settings.push(...page.rows.map(toSetting));
    if (page.next <= offset) break;
    offset = page.next;
  } while (offset < page.total);
  return settings;
}

export const APP_TARGET = "application:app";

export function applySetting(setting: YabSetting, value: unknown): Promise<ApplyResult> {
  const target = setting.target && setting.target !== APP_TARGET ? setting.target : undefined;
  return applyAction(`settings.set.${setting.id}`, { value }, target);
}

export function formatSettingValue(setting: Pick<YabSetting, "kind">, value: unknown): string {
  if (setting.kind === "boolean") return value ? "On" : "Off";
  if (value === "" || value === null || value === undefined) return "Not set";
  return String(value);
}
