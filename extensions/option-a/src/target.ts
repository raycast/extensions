import { getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";
import { accessSync, constants, existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { promisify } from "node:util";
import { Answer, answer } from "./answer";

/** Scripts are edited, and programs outside Applications shown in Finder: opening one could run it. */
export type Item = { how: "open" | "edit" | "reveal"; target: string };
/** What to open, what to copy, and a line to show when there is something to say. */
export type Action = { items?: Item[]; line?: string; value?: string };

const MAX = 10;
const DOMAINS =
  "com org net io it co uk dev app ai eu me gov edu info xyz so sh tv ly fm gg de fr es nl be ch at se no dk fi pl pt ie ca au nz jp br in us cc page blog site cloud tech news shop store online wiki".split(
    " ",
  );
/** Bare names count as files only with one of these endings. "js" is left out: Next.js, Node.js. */
const TYPES =
  "pdf md txt rtf doc docx xls xlsx csv tsv ppt pptx pages numbers key epub html htm png jpg jpeg heic gif webp svg tiff psd ai mp3 m4a wav flac mp4 mov mkv zip gz dmg json jsonl yaml yml toml xml plist log sql sqlite rs py ts tsx jsx swift sh css ipynb gpx fit ics eml canvas base excalidraw app".split(
    " ",
  );
const HOME = /^(~|\$HOME|\$\{HOME\})\//;
const FULL = /^(~\/|\$HOME\/|\$\{HOME\}\/|file:\/\/|\/Users\/|\/Volumes\/|\/Applications\/|\/private\/)/;

/** Decides what the highlighted text is. */
export async function decide(selected: string): Promise<Action> {
  const text = selected.trim();
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 1) {
    // Every line a path or a link, or one path that the window wrapped.
    const items = lines.slice(0, MAX + 1).map((line) => fileItem(existingPath(line)) ?? linkItem(clean(line)));
    if (lines.length <= MAX && items.every((item) => item !== undefined)) return { items };
    return { items: [fileItem(existingPath(lines.join("")) ?? existingPath(lines.join(" "))) ?? search(text)] };
  }
  const file = fileItem(existingPath(text));
  if (file) return { items: [file] };

  const note = text
    .match(/^\[\[([^|#]*).*\]\]$/)?.[1]
    .replace(/\]\]$/, "")
    .trim();
  if (note && !note.includes("[")) {
    const item = fileItem((await find(`${note.replace(/(\.md)+$/, "")}.md`))[0]);
    return item ? { items: [item] } : { line: `No note called ${note}` };
  }
  const answered: Answer | undefined = await answer(text);
  if (answered) return answered;

  const word = clean(text);
  if (!word) return { line: "Nothing highlighted" };
  const missing = FULL.test(word);
  const link = linkItem(word);
  // "github.com/x/README.md" is a link; "deploy.sh" may be either, so files go first.
  if (!link || missing || !word.includes("/")) {
    const plain = stripPosition(unescape(word));
    const name = missing ? basename(plain) : plain; // it may have moved
    const hits = missing || looksLikeName(name) ? await find(name) : [];
    if (hits.length > MAX) return { line: `${hits.length} files have that name, highlight more of the path` };
    const item = fileItem(hits[0]);
    if (item) {
      const folder = basename(dirname(hits[0]));
      if (hits.length > 1)
        return { items: [item], line: `${hits.length} files have that name, opened the newest, in ${folder}` };
      return { items: [item], line: missing ? `Moved, found it in ${folder}` : undefined };
    }
    if (missing) return { line: `File not found: ${name}` };
  }
  return { items: [link ?? search(text)] };
}

function fileItem(path?: string): Item | undefined {
  if (!path) return;
  const ending = extname(path).slice(1).toLowerCase();
  const item = (how: Item["how"], target = path) => ({ how, target });
  if (/^(sh|zsh|bash|command|tool|py|rb|pl)$/.test(ending)) return item("edit");
  if (/^(pkg|mpkg|terminal|workflow|action|scpt|jar)$/.test(ending)) return item("reveal");
  if (ending === "app" && !/^\/(Applications|System)\//.test(path)) return item("reveal");
  // Notes open in Obsidian, not in the text editor.
  if (/^(md|canvas|base)$/.test(ending) && inVault(path)) return item("open", `obsidian://open?path=${encode(path)}`);
  return item(!ending && isFile(path, constants.X_OK) ? "reveal" : "open");
}

function inVault(path: string): boolean {
  return existsSync(join(path, ".obsidian")) || (path !== "/" && inVault(dirname(path)));
}

/** False too when the path cannot be read, or is too long to be one. */
function isFile(path: string, access = constants.F_OK) {
  try {
    accessSync(path, access);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** Removes the quotes, brackets and punctuation that get highlighted along with the text. */
function clean(text: string) {
  // [label](target) keeps only the target.
  const target = text.match(/^\[.*\]\((.*)\)$/s)?.[1] ?? text;
  let rest = target.replace(/^[\s"'`<([{“‘«]+/, "");
  const count = (sign: string) => rest.split(sign).length;
  while (/[\s"'`>)\]},.;:!?”’»]$/.test(rest)) {
    // A bracket that also opens inside belongs to the text: wiki/Example_(film)
    const pair = ["()", "[]", "{}"].find((p) => rest.endsWith(p[1]));
    if (pair && count(pair[0]) >= count(pair[1])) break;
    rest = rest.slice(0, -1);
  }
  return rest;
}

function existingPath(text: string) {
  // As written first: a real name can end in ")" or contain a backslash.
  for (const written of [text.trim(), clean(text)]) {
    const base = written.replace(/^file:\/\/(localhost)?/, "");
    for (const full of [base, unescape(base), decode(base)].map(expand)) {
      const path = [full, stripPosition(full)].find((p) => p.length > 1 && existsSync(p));
      if (path) return path;
    }
  }
  // Words after the path were highlighted too: keep the longest part that is a real file.
  const words = expand(unescape(clean(text))).split(" ");
  while (words.length > 1) {
    words.pop();
    const path = stripPosition(clean(words.join(" ")));
    if (extname(path) && isFile(path)) return path;
  }
}

/** The full path, or nothing when the text is not one. */
function expand(text: string) {
  const path = text.replace(HOME, `${homedir()}/`);
  return path.startsWith("/") ? path : "";
}

/** "main.rs:42:7" and "main.rs#L42" name the file main.rs. */
function stripPosition(text: string) {
  return text.replace(/#L\d((?!#L).)*$/s, "").replace(/(:[\d-]+){1,2}$/, "");
}

/** Undoes Terminal escaping: "CAE\ Interactive\ IOS.pdf". */
function unescape(text: string) {
  return text.replace(/\\(.)/gs, "$1");
}

function decode(text: string) {
  try {
    return decodeURIComponent(text.replace(/%(?![\da-f]{2})/gi, "%25"));
  } catch {
    return text;
  }
}

function encode(text: string) {
  const code = (sign: string) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`;
  return encodeURIComponent(text).replace(/[!'()*]/g, code);
}

function linkItem(word: string): Item | undefined {
  const target = linkTo(word);
  return target ? { how: "open", target } : undefined;
}

function linkTo(word: string) {
  const domain = /^[a-z\d-]+(\.[a-z\d-]+)+$/i;
  if (/\s/.test(word)) return;
  if (word.includes("://")) return /^(?!file:)[a-z][a-z\d+.-]*:\/\/./i.test(word) ? word : undefined;
  if (/^(mailto|tel):/.test(word)) return word;
  const [user, at] = word.split(/@(.*)/s);
  if (at !== undefined && !/[/?#]/.test(user))
    return /^[\w.%+-]+$/.test(user) && domain.test(at) ? `mailto:${word}` : undefined;
  const [, host, port] = word.match(/^([^/?#:]*)(:\d+)?(?=[/?#]|$)/) ?? [];
  if (host === undefined) return;
  if (host === "localhost" && word !== host) return `http://${word}`;
  const known = host.startsWith("www.") || DOMAINS.includes(host.split(".").pop()!.toLowerCase());
  return domain.test(host) && known && port !== ":" ? `https://${word}` : undefined;
}

function search(text: string): Item {
  const words = [...text].slice(0, 1500).join("").trim().split(/\s+/);
  const address = getPreferenceValues<Preferences>().search?.trim() || "https://www.google.com/search?q=";
  return { how: "open", target: address + encode(words.join(" ")) };
}

function looksLikeName(text: string) {
  const ending = extname(text).slice(1).toLowerCase();
  const known = TYPES.includes(ending) || (ending === "js" && text.includes("/"));
  return known && text.length < 400 && !text.includes("://");
}

/** Files called `text`, or whose path ends with it, newest first. The first folder that has any wins. */
async function find(text: string) {
  const name = basename(text);
  const ending = `/${text.replace(/^(\.\/)+/, "").replace(/^\/+|\/+$/g, "")}`.toLowerCase();
  const folders = (getPreferenceValues<Preferences>().folders || "Desktop; Documents; Downloads; iCloud Drive")
    .split(";")
    .map((folder) => folder.trim())
    .filter(Boolean)
    .map((folder) =>
      folder === "iCloud Drive"
        ? join(homedir(), "Library/Mobile Documents/com~apple~CloudDocs")
        : folder.startsWith("/")
          ? folder
          : join(homedir(), folder.replace(/^~\//, "")),
    );
  if (ending.endsWith(".app")) folders.push("/Applications");
  // All folders at once, so the first one never waits for the others.
  const answers = folders.map((folder) => spotlight(name, folder));
  for (const answer of answers) {
    const hits = (await answer).filter(
      (path) => path.toLowerCase().endsWith(ending) && !/\/(node_modules|target|\.build|\.git)\//.test(path),
    );
    const changed = (path: string) => statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    if (hits.length) return hits.sort((a, b) => changed(b) - changed(a));
  }
  return [];
}

async function spotlight(name: string, folder: string) {
  const question = `kMDItemFSName == "${name.replace(/[\\"*?]/g, "\\$&")}"c`;
  try {
    const { stdout } = await promisify(execFile)("/usr/bin/mdfind", ["-0", "-onlyin", folder, question], {
      timeout: 1500,
      maxBuffer: 2 ** 26,
    });
    return stdout.split("\0").filter(Boolean);
  } catch {
    return [];
  }
}
