// The setup: what is already on the viewer's GitHub, and the workflow, the README embeds and the
// one-paste prompt for a choice. The texts are glancecard's README blocks, rewritten by
// glancecard's own site editor (site/editor.js), then filled in with the viewer's login,
// repositories and the latest release, so they say what the website's editor says.
import {
  DARK_LOOKS,
  LIGHT,
  LIGHT_LOOKS,
  LOOKS,
  embed,
  fileNames,
  lightOf,
  parseThemes,
  plan,
  prompt,
  workflow,
  type Choice,
  type Plan,
} from "glancecard/setup";
import { REPO_SECTIONS, THEME_NAMES, fileBases } from "glancecard";
import { gh, restOrNull, viewerLogin } from "./github";
import { DEPENDABOT, EMBED, PROMPT, README_VERSION, WORKFLOW } from "./templates";
import {
  drawingFor,
  drawsYear,
  placeCard,
  yearInPlace,
  type CardRef,
  type Drawing,
  type Patched,
} from "./workflow-patch";

export const WORKFLOW_PATH = ".github/workflows/glancecard.yml";
export const DEPENDABOT_PATH = ".github/dependabot.yml";

/** What the form asks: what gets a card, and the editor's choice. */
export interface Setup {
  profile: boolean;
  /** The profile's year in review, drawn beside its card (`year: true`); only with the profile. */
  year: boolean;
  repos: string[];
  choice: Required<Pick<Choice, "mode" | "dark" | "light" | "look" | "calendar" | "stars" | "sections">> & {
    refresh: { often: "day" | "week"; utcHour: number; zone: string };
  };
}

/** What a card asks of the setup: itself among the cards, in its look, drawn its way. */
export interface SetupRequest {
  profile: boolean;
  /** The year in review beside the profile card. */
  year?: boolean;
  repo?: string;
  /**
   * The card's look and drawing; absent, the workflow's own for it, so only the year changes. The
   * year card has no stars chart, so it leaves the profile's as it is.
   */
  choice?: Pick<Setup["choice"], "mode" | "dark" | "light" | "look" | "calendar"> & { stars?: string };
  sections?: string[];
}

/** A glancecard step found in a workflow, read back into a Setup as far as it goes. */
export interface FoundWorkflow {
  path: string;
  url: string;
  text: string;
  version: string | null;
  steps: number;
  outDir: string;
  setup: Setup;
}

export interface SetupStatus {
  login: string;
  /** The profile repository, `<login>/<login>`, where the cards live; null when it does not exist. */
  home: { branch: string; url: string } | null;
  workflow: FoundWorkflow | null;
  dependabot: { present: boolean; watchesActions: boolean };
  /** glancecard's latest release; null when GitHub could not say, which never makes a workflow look behind. */
  latest: string | null;
  lastRun: { conclusion: string | null; status: string; url: string; at: string } | null;
  cards: string[];
}

/**
 * The release taken as the latest when GitHub cannot say which it is: a 1.x, so the workflow is written
 * with `@v1`, which runs the latest release whatever it is. README_VERSION is only what the templates
 * were written with, a release that never moves.
 */
export const FALLBACK_RELEASE = "v1.0.0";

export const decode = (content: string) => Buffer.from(content, "base64").toString("utf8");

/** The profile repository, where the workflow and the cards live: `<login>/<login>`. */
export const profileRepo = (login: string) => `${login}/${login}`;

/** Whether a `dependabot.yml` already watches GitHub Actions. */
export const watchesActions = (text: string) => /package-ecosystem:\s*["']?github-actions/.test(text);

/** Reads what the viewer already has: the profile repository, a glancecard workflow, Dependabot, the cards. */
export async function readSetupStatus(defaultZone: string): Promise<SetupStatus> {
  const login = await viewerLogin();
  const repo = profileRepo(login);
  const [home, latest] = await Promise.all([
    restOrNull<{ default_branch: string; html_url: string }>(`/repos/${repo}`),
    // Only a version to write: the setup goes on without it.
    restOrNull<{ tag_name: string }>("/repos/gfazioli/glancecard/releases/latest").catch(() => null),
  ]);
  const status: SetupStatus = {
    login,
    home: home && { branch: home.default_branch, url: home.html_url },
    workflow: null,
    dependabot: { present: false, watchesActions: false },
    latest: latest?.tag_name ?? null,
    lastRun: null,
    cards: [],
  };
  if (!home) return status;

  const [found, dependabot] = await Promise.all([
    findWorkflow(repo, defaultZone),
    restOrNull<{ content: string }>(`/repos/${repo}/contents/${DEPENDABOT_PATH}`),
  ]);
  status.workflow = found;
  if (dependabot) {
    status.dependabot = {
      present: true,
      watchesActions: watchesActions(decode(dependabot.content)),
    };
  }
  if (found) {
    const file = found.path.split("/").pop();
    const [runs, cards] = await Promise.all([
      restOrNull<{
        workflow_runs: { conclusion: string | null; status: string; html_url: string; created_at: string }[];
      }>(`/repos/${repo}/actions/workflows/${file}/runs?per_page=1`),
      restOrNull<{ name: string; type: string }[]>(`/repos/${repo}/contents/${found.outDir}`),
    ]);
    const run = runs?.workflow_runs[0];
    if (run) status.lastRun = { conclusion: run.conclusion, status: run.status, url: run.html_url, at: run.created_at };
    status.cards = (Array.isArray(cards) ? cards : [])
      .filter((c) => c.type === "file" && c.name.endsWith(".svg"))
      .map((c) => c.name);
  }
  return status;
}

/** The first workflow in the profile repository that runs glancecard, glancecard.yml looked at first. */
async function findWorkflow(repo: string, defaultZone: string): Promise<FoundWorkflow | null> {
  const listing = await restOrNull<{ name: string; path: string }[]>(`/repos/${repo}/contents/.github/workflows`);
  if (!Array.isArray(listing)) return null;
  const candidates = listing
    .filter((f) => /\.ya?ml$/.test(f.name))
    .sort((a, b) => Number(b.name.includes("glancecard")) - Number(a.name.includes("glancecard")))
    .slice(0, 8);
  for (const f of candidates) {
    const file = await restOrNull<{ content: string; html_url: string }>(`/repos/${repo}/contents/${f.path}`);
    if (!file) continue;
    const text = decode(file.content);
    // A step of its own, not a mention in a comment.
    if (/^\s*(?:-\s+)?uses:\s*["']?gfazioli\/glancecard@/m.test(text))
      return { path: f.path, url: file.html_url, text, ...parseWorkflow(text, defaultZone) };
  }
  return null;
}

/** A Setup read back from a workflow's first glancecard step, as far as its inputs say. */
export function parseWorkflow(file: string, defaultZone: string): Omit<FoundWorkflow, "path" | "url" | "text"> {
  // Read without its comment lines (a commented-out step is no step) and without CRLF.
  const text = file
    .split(/\r?\n/)
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
  const steps = text.split(/gfazioli\/glancecard@/).length - 1;
  // The first step's `with:` block: from the first glancecard line to the next step.
  const first = text.slice(text.indexOf("gfazioli/glancecard@")).split(/\n\s*- (?:uses|name|run):/)[0];
  const input = (name: string) =>
    first.match(new RegExp(`^\\s*${name}:\\s*["']?([^"'#\\n]+?)["']?\\s*(?:#.*)?$`, "m"))?.[1].trim() ?? null;
  // `@v0.9.0`, or a SHA with its version in a comment: `@<sha> # v0.9.0`.
  const ref = first.slice("gfazioli/glancecard@".length).match(/^([^\s#"']+)["']?(?:\s*#\s*(v[\d.]+))?/);
  // A block (`|`, `|-`, `>`…, a comment after it or after a repository), or one line.
  const reposBlock = first.match(
    /^\s*repos:[ \t]*[|>][-+]?[ \t]*(?:#.*)?\n((?:[ \t]+[^\s:#]+\/[^\s:#]+[ \t]*(?:#.*)?\n?)+)/m,
  )?.[1];
  const reposLine = input("repos");
  const repos = reposBlock
    ? reposBlock
        .split("\n")
        .map((l) => l.replace(/#.*/, "").trim())
        .filter(Boolean)
    : reposLine && !/^[|>]/.test(reposLine)
      ? reposLine.split(/[\s,]+/).filter(Boolean)
      : [];
  const cron = text.match(/cron:\s*["']([^"']+)["']/)?.[1] ?? "30 5 * * *";
  const [, hour, , , weekday] = cron.split(/\s+/);
  return {
    version: ref ? (ref[2] ?? ref[1]) : null,
    steps,
    outDir: input("out-dir") ?? "glancecard",
    setup: {
      // In any step: a profile kept apart from the repositories has a step of its own.
      profile: /^\s*profile:[ \t]*["']?[^\s"'#]/m.test(text),
      year: drawsYear(file),
      repos,
      choice: {
        ...choiceOfDrawing({
          theme: input("theme") ?? "both",
          calendar: input("calendar") ?? "chart",
          stars: input("stars-chart") ?? "steps",
          sections: "all",
        }),
        // `all` is the Action's default, the same as no line.
        sections: (input("sections")?.split(/[\s,]+/) ?? []).filter((s) => s && s !== "all"),
        refresh: {
          often: weekday && weekday !== "*" ? "week" : "day",
          utcHour: Number.isInteger(Number(hour)) ? Number(hour) : 5,
          zone: validZone(input("time-zone")) ?? defaultZone,
        },
      },
    },
  };
}

/** An IANA zone Intl knows, or null: a mistyped one would stop the form from drawing its hours. */
function validZone(zone: string | null): string | null {
  if (!zone) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return null;
  }
}

/** A workflow step's drawing as the editor's choice, as far as it maps onto one. */
export const choiceOfDrawing = (d: Drawing): Omit<Setup["choice"], "sections" | "refresh"> => ({
  ...choiceOfTheme(d.theme),
  calendar: d.calendar === "grid" ? "grid" : "chart",
  stars: d.stars,
});

/** The editor's choice for a `theme` input, as far as it maps onto one. */
function choiceOfTheme(value: string | null): Pick<Setup["choice"], "mode" | "dark" | "light" | "look"> {
  const names = (value ?? "both")
    .split(/[\s,]+/)
    .filter(Boolean)
    .flatMap((n) => (n === "both" ? ["dark", "light"] : [n]));
  const named = names.map((n) => (n === "dark" ? "midnight" : n === "light" ? LIGHT : n));
  const [a, b] = named;
  if (named.length >= 2 && DARK_LOOKS.includes(a)) {
    return { mode: "follow", dark: a, light: b === LIGHT && lightOf(a) !== LIGHT ? "daylight" : "own", look: a };
  }
  if (DARK_LOOKS.includes(a) && lightOf(a) === a) return { mode: "follow", dark: a, light: "own", look: a };
  if (LOOKS.includes(a)) return { mode: "one", dark: "midnight", light: "own", look: a };
  return { mode: "follow", dark: "midnight", light: "own", look: "midnight" };
}

export const DEFAULT_SETUP = (zone: string): Setup => ({
  profile: true,
  year: false,
  repos: [],
  choice: {
    mode: "follow",
    dark: "midnight",
    light: "own",
    look: "midnight",
    calendar: "chart",
    stars: "steps",
    sections: [],
    refresh: { often: "day", utcHour: 5, zone },
  },
});

/** `text` with its one `from` replaced; a missing or doubled anchor is an error, as in the editor. */
function swap(text: string, from: string, to: string): string {
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0)
    throw new Error(`glancecard's README has moved: ${JSON.stringify(from.slice(0, 50))}`);
  return text.slice(0, at) + to + text.slice(at + from.length);
}

export const planOf = (setup: Setup): Plan =>
  plan({
    ...setup.choice,
    refresh: { ...setup.choice.refresh, explicit: true },
    // The sections are the repositories' choice: with no repository they say nothing.
    sections: setup.repos.length && setup.choice.sections.length ? setup.choice.sections : undefined,
  });

const pin = (text: string, version: string) =>
  swap(text, `gfazioli/glancecard@${README_VERSION}`, `gfazioli/glancecard@${version}`);

/**
 * Whether the profile card needs a step of its own: the Action reads a step's star histories, for
 * its profile too, only when its sections include the stars, and the form's sections are the
 * repositories' choice.
 */
const profileApart = (setup: Setup) =>
  setup.profile &&
  setup.repos.length > 0 &&
  setup.choice.sections.length > 0 &&
  !setup.choice.sections.includes("stars");

// The year in review. glancecard's own setup editor learned it after 1.1.0 (gfazioli/glancecard
// b4c246d and f4b4708, not yet on npm): until it ships, these add it to the texts 1.1.0's editor
// returns exactly as that editor writes it, which `plan({ year })` will then replace.

/** The workflow with `year: true` first among the step's extra inputs, after its time zone. */
function yearInWorkflow(out: string, p: Plan): string {
  const zone = p.refresh.zone ? `\n          time-zone: ${p.refresh.zone}` : "";
  const anchor = `            your-login/another-repo${zone}`;
  return swap(out, anchor, `${anchor}\n          year: true`);
}

/** A card's own element in an embed: its <picture>, or its one-line <img>. */
function cardElement(text: string, base: string): string {
  const picture = text.match(/^ *<picture>\n[\s\S]*?<\/picture>/m)?.[0];
  if (picture?.includes(`glancecard/${base}`)) return picture;
  const img = text.split("\n").find((l) => /^ *<img /.test(l) && l.includes(`glancecard/${base}`));
  if (!img) throw new Error(`glancecard's README has moved: no card of ${base} to put the year after`);
  return img.replace(/<br>$/, "");
}

/** The embed with the year card after `base`'s, in the same looks, with its own alt. */
function withYearCard(text: string, base: string, alt: string, yearAlt: string): string {
  const card = cardElement(text, base);
  const year = card.split(`glancecard/${base}`).join("glancecard/year").split(`alt="${alt}"`).join(`alt="${yearAlt}"`);
  return swap(text, card, `${card}<br>\n${year}`);
}

/** The one-paste prompt with the year: its input, its file checked after the run, its card in the README. */
function yearInPrompt(text: string, p: Plan): string {
  const zone = `             time-zone: ${p.refresh.promptZone ?? "<zone>"}`;
  let out = swap(text, zone, `${zone}\n             year: true`);
  const look = p.embed.picture ? p.embed.dark : p.embed.look;
  const file = (base: string) => `glancecard/${fileNames(base, p.themes).find(([t]) => t === look)?.[1]}`;
  out = swap(out, `check that ${file("profile")} is now`, `check that ${file("profile")} and ${file("year")} are now`);
  out = swap(
    out,
    "Add my profile card to my profile README where it fits best",
    "Add my profile card and my year in review to my profile README where they fit best",
  );
  out = withYearCard(out, "profile", "<login>'s GitHub activity", "<login>'s year in review");
  // With the year above it too, the repositories' card is the profile card's embed, not both.
  const tag = p.embed.picture ? "<picture>" : "<img>";
  return swap(out, `with the same ${tag} pointing at`, `with the profile card's ${tag} pointing at`);
}

/** The workflow file for a setup, with the viewer's login and repositories and the latest release pinned. */
export function buildWorkflow(setup: Setup, login: string, version: string): string {
  const p = planOf(setup);
  const apart = profileApart(setup);
  const year = setup.profile && setup.year;
  let out = pin(workflow(WORKFLOW, p), version);
  // Apart, the year goes with the profile into its own step.
  if (year && !apart) out = yearInWorkflow(out, p);
  out = swap(out, "          profile: your-login\n", setup.profile && !apart ? `          profile: ${login}\n` : "");
  const repos = "\n          repos: |\n            your-login/your-repo\n            your-login/another-repo";
  out = swap(
    out,
    repos,
    setup.repos.length ? `\n          repos: |\n${setup.repos.map((r) => `            ${r}`).join("\n")}` : "",
  );
  out = `${out.replace(/^# \.github\/workflows\/glancecard\.yml\n/, "")}\n`;
  if (!apart) return out;
  // The profile in a second step, drawn the same way with every section, so it keeps its stars.
  const want = {
    theme: p.theme ?? "both",
    calendar: p.calendar ?? "chart",
    stars: p.stars ?? "steps",
    sections: "all",
  };
  return placeCard(out, { kind: "profile", login, year }, want).text;
}

export const dependabotFile = () => `${DEPENDABOT}\n`;

/** The entry alone, for a `dependabot.yml` that already has its `version` and `updates`. */
export const dependabotEntry = () =>
  `${DEPENDABOT.split("\n")
    .slice(DEPENDABOT.split("\n").indexOf("updates:") + 1)
    .join("\n")}\n`;

/** The embed for one card's files, as the README writes it, pointing under `prefix`; with `yearAlt`, the year card after it. */
function embedAt(p: Plan, prefix: string, base: string, alt: string, yearAlt?: string): string {
  const text = embed(EMBED, p);
  // One pass over the template's own placeholders, so a substituted path (a repository named "year…") is never rewritten again.
  return (yearAlt ? withYearCard(text, "your-repo", "your-repo at a glance", yearAlt) : text)
    .replace(/glancecard\/(your-repo|year)/g, (_, name: string) => `${prefix}${name === "year" ? "year" : base}`)
    .replace("your-repo at a glance", alt);
}

/** The profile README's embed, and the year in review's after it: the cards sit beside it, so the paths are relative. */
export const profileEmbed = (p: Plan, login: string, outDir = "glancecard", year = false) =>
  embedAt(p, `${outDir}/`, "profile", `${login}'s GitHub activity`, year ? `${login}'s year in review` : undefined);

/** A repository README's embed: the cards live in the profile repository, so the paths are raw URLs. */
export function repositoryEmbed(
  p: Plan,
  full: string,
  base: string,
  home: { login: string; branch: string; outDir?: string },
) {
  const prefix = `https://raw.githubusercontent.com/${profileRepo(home.login)}/${home.branch}/${home.outDir ?? "glancecard"}/`;
  return embedAt(p, prefix, base, `${full.split("/")[1]} at a glance`);
}

/** One card's change to the workflow the viewer has: the card, the patched file, the plan its embed is written with. */
export interface CardPatch {
  card: CardRef;
  patched: Patched;
  plan: Plan;
}

/**
 * The plan's files and embed for a `theme` input as the Action reads it: the files it names, a <picture>
 * when it has a dark side and a light one, its first look alone otherwise. The editor's choice cannot say
 * every input (`light, dark` reads back as Daylight alone, `midnight, daylight` as dark and light), and an
 * embed must name the files the Action writes. An input glancecard cannot read leaves the plan as it is.
 */
function withThemes(p: Plan, theme: string): Plan {
  let themes: string[];
  try {
    themes = parseThemes(theme);
  } catch {
    return p;
  }
  const isLight = (t: string) => t === "light" || LIGHT_LOOKS.includes(t);
  const dark = themes.find((t) => !isLight(t));
  const light = themes.find(isLight);
  return {
    ...p,
    themes,
    embed: dark && light ? { picture: true, dark, light } : { picture: false, look: themes[0] },
  };
}

/** The change a card's request makes to a workflow the viewer has; throws when the workflow cannot take it. */
export function cardPatch(workflow: FoundWorkflow, request: SetupRequest, login: string): CardPatch {
  const card: CardRef = request.repo
    ? { kind: "repo", full: request.repo }
    : { kind: "profile", login, year: request.year };
  // What the request leaves open stays as the workflow draws the card: everything, when only the year is asked for.
  const drawn = drawingFor(workflow.text, card);
  const p = plan({
    ...(drawn && choiceOfDrawing(drawn)),
    ...request.choice,
    sections: request.sections && request.sections.length < REPO_SECTIONS.length ? request.sections : undefined,
    // The embed's credit line says how often the workflow already refreshes.
    refresh: { often: workflow.setup.choice.refresh.often },
  });
  // Without a choice, the drawing as it is, to the letter: a theme the editor would spell otherwise moves
  // nothing, and the embed names that theme's files. The profile card stays in its step, whatever the
  // step's sections or condition, and only its year line changes.
  if (!request.choice && drawn) {
    const patched =
      (card.kind === "profile" && yearInPlace(workflow.text, card)) || placeCard(workflow.text, card, drawn);
    return { card, patched, plan: withThemes(p, drawn.theme) };
  }
  const want = {
    theme: p.theme ?? "both",
    calendar: p.calendar ?? "chart",
    stars: p.stars ?? "steps",
    sections: p.sections ?? "all",
  };
  return { card, patched: placeCard(workflow.text, card, want), plan: p };
}

/** The file name a repository's cards get in a step drawing `repos`: its name, or owner-name when another shares it. */
export const fileBase = (repos: string[], full: string) => fileBases(repos).get(full) ?? full.split("/")[1];

/** The README's one-paste prompt for a coding agent, for the setup. It sets up the profile card always, so it is offered only with it. */
export function buildPrompt(setup: Setup, version: string): string {
  const p = planOf(setup);
  const out = pin(setup.year ? yearInPrompt(prompt(PROMPT, p), p) : prompt(PROMPT, p), version);
  // The README's line lets the agent pick three repositories; the form already chose, none included.
  const chosen = swap(
    out,
    "<owner/name, owner/name — or leave this line as it is, and pick my 3 most-starred public repositories that are not forks>",
    setup.repos.length ? setup.repos.join(", ") : "none: only my profile card",
  );
  if (!profileApart(setup)) return chosen;
  // The year goes with the profile: the Action refuses `year: true` in a step without `profile`.
  const moved = setup.year
    ? "`profile: <login>` and `year: true` in a second gfazioli/glancecard step of their own, with the same inputs but no `repos` and no `sections` lines, and take `year: true` out of the first step"
    : "`profile: <login>` in a second gfazioli/glancecard step of its own, with the same inputs but no `repos` and no `sections` lines";
  return swap(
    chosen,
    "\n\nChange nothing else,",
    `\n\nOne change to the workflow above: the \`sections\` line leaves out the stars, and in the same step it would leave them out of my profile card too. So put ${moved}.\n\nChange nothing else,`,
  );
}

/** GitHub's "new file" page, filled in: the viewer only presses Commit. */
export const newFileUrl = (login: string, branch: string, filename: string, value: string) =>
  `https://github.com/${profileRepo(login)}/new/${encodeURIComponent(branch)}?filename=${encodeURIComponent(filename)}&value=${encodeURIComponent(value)}`;

export const editFileUrl = (login: string, branch: string, filename: string) =>
  `https://github.com/${profileRepo(login)}/edit/${encodeURIComponent(branch)}/${filename}`;

/**
 * The page that edits a repository's README, whatever its name (README.md, readme.md, README.rst…),
 * or the page that creates README.md when it has none.
 */
export async function readmeEditUrl(full: string): Promise<string> {
  const branch = await defaultBranch(full);
  const readme = await restOrNull<{ path: string }>(`/repos/${full}/readme`);
  return readme
    ? `https://github.com/${full}/edit/${encodeURIComponent(branch)}/${readme.path}`
    : `https://github.com/${full}/new/${encodeURIComponent(branch)}?filename=README.md`;
}

export const workflowRunUrl = (login: string, path: string) =>
  `https://github.com/${profileRepo(login)}/actions/workflows/${path.split("/").pop()}`;

/** The default branch of a repository, for its README editor. */
export async function defaultBranch(full: string): Promise<string> {
  return (await gh().rest<{ default_branch: string }>(`/repos/${full}`)).data.default_branch;
}

/**
 * An existing `dependabot.yml` with the entry that watches GitHub Actions added at the end of its
 * `updates` list, indented like the entries already there; null when the file has no block list
 * to add it to (`updates: []`, no `updates` at all), which is left to the viewer.
 */
export function withDependabotEntry(text: string): string | null {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.replace(/\s+$/, "").split(/\r?\n/);
  const at = lines.findIndex((l) => /^updates:[ \t]*(?:#.*)?$/.test(l));
  if (at < 0) return null;
  let end = at + 1;
  // The block runs to the next top-level key: a comment in the first column does not end it, nor
  // does an entry there (`updates:` followed by `- package-ecosystem` is valid YAML).
  while (end < lines.length && !/^[^\s#-]/.test(lines[end])) end++;
  while (end > at + 1 && !lines[end - 1].trim()) end--;
  const block = lines.slice(at + 1, end);
  // An entry whose dash stands alone on its line (valid, if rare) gives no indentation to copy: left to the viewer.
  if (block.some((l) => /^\s*-\s*(?:#.*)?$/.test(l))) return null;
  const item = block.find((l) => /^\s*-\s/.test(l));
  const indent = item ? (item.match(/^(\s*)-/)?.[1] ?? "  ") : "  ";
  const entry = dependabotEntry()
    .trimEnd()
    .split("\n")
    .map((l) => indent + l.slice(2));
  lines.splice(end, 0, ...entry);
  return `${lines.join(eol)}${eol}`;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A README with the profile card's embed: as it is when the embed is already there, the embed in
 * place of an older glancecard embed of the profile (a `<picture>` or an `<img>` of a card in
 * glancecard's folder or one of `outDirs`, with its credit line), or at the end.
 */
export function withProfileEmbed(
  readme: string,
  embedText: string,
  outDirs: (string | undefined)[] = [],
): { text: string; how: "kept" | "replaced" | "added" } {
  if (readme.includes(embedText)) return { text: readme, how: "kept" };
  const known = outDirs.filter((d): d is string => Boolean(d));
  const dirs = [...new Set([...known, "glancecard"])].map(escapeRegExp).join("|");
  // The profile's cards only: `profile.svg`, or `profile-<theme>.svg`; a repository's card may start with "profile" too.
  const themes = THEME_NAMES.map(escapeRegExp).join("|");
  const card = (name: string) => `(?:${dirs})/${name}(?:-(?:${themes}))?\\.svg\\b`;
  const pictureOf = (file: string) =>
    `<picture>(?:(?!</picture>)[\\s\\S])*?["/]${file}(?:(?!</picture>)[\\s\\S])*</picture>`;
  const imgOf = (file: string) => `<img [^>\\n]*src="(?:[^"\\n]*/)?${file}[^>\\n]*>`;
  // The year in review right after it (`year.svg`, `year-<theme>.svg`, `year-2026-<theme>.svg`) is part of it.
  const yearCard = card("year(?:-\\d{4})?");
  const year = `(?:<br>[ \\t]*\\n?[ \\t]*(?:${pictureOf(yearCard)}|${imgOf(yearCard)}))?`;
  const credit = `(?:<br>)?(?:[ \\t]*\\n?[ \\t]*<sub>Made with <a href="https://github\\.com/gfazioli/glancecard">glancecard</a>[^\\n]*?</sub>)?`;
  const picture = new RegExp(`${pictureOf(card("profile"))}${year}${credit}`);
  const img = new RegExp(`${imgOf(card("profile"))}${year}${credit}`);
  const found = readme.match(picture) ?? readme.match(img);
  if (found?.index !== undefined) {
    const text = readme.slice(0, found.index) + embedText + readme.slice(found.index + found[0].length);
    return { text, how: "replaced" };
  }
  return { text: `${readme.replace(/\s+$/, "")}\n\n${embedText}\n`, how: "added" };
}

/** A glancecard step's `uses:` line: its head, the ref, a closing quote, a comment. */
const GLANCECARD_STEP = /^(\s*(?:-\s+)?uses:\s*["']?gfazioli\/glancecard@)([^\s"'#]+)(["']?)([ \t]*(?:#.*)?)$/gm;
const COMMIT_SHA = /^[0-9a-f]{40}$/;

/**
 * A workflow with its glancecard steps moved to `version`: a tag to the tag; a commit SHA (`@<sha> #
 * v0.9.0`, Dependabot's way) to `sha`, the release's commit, with the comment saying the version, or
 * left as it is without one.
 */
export const withVersion = (text: string, version: string, sha?: string) =>
  text.replace(GLANCECARD_STEP, (line, head: string, ref: string, quote: string, comment: string | undefined) => {
    if (!COMMIT_SHA.test(ref)) return `${head}${version}${quote}${comment ?? ""}`;
    if (!sha) return line;
    const said = comment && /v\d+\.\d+\.\d+[\w.-]*/.test(comment);
    return `${head}${sha}${quote}${said ? comment.replace(/v\d+\.\d+\.\d+[\w.-]*/, version) : ` # ${version}`}`;
  });

/**
 * What a workflow is written with for the latest release: from 1.0.0 on its major tag (`v1`), which
 * glancecard moves to every 1.x release, so the workflow runs the latest one with nothing to merge;
 * before 1.0.0 the release itself.
 */
export const actionRef = (latest: string) => latest.match(/^(v[1-9]\d*)\.\d+\.\d+$/)?.[1] ?? latest;

/** Whether a workflow's version runs the latest release: the release itself, or its major tag. */
export const followsLatest = (version: string, latest: string) => version === latest || version === actionRef(latest);

/** Whether a glancecard step is pinned to a commit SHA, the way Dependabot keeps it. */
export const pinnedBySha = (text: string) => [...text.matchAll(GLANCECARD_STEP)].some((m) => COMMIT_SHA.test(m[2]));

/**
 * The workflow moved on: a step on a tag to the latest release's major tag (`v1`); a step pinned by
 * SHA, a choice to keep, to the latest release's commit, asking GitHub for it.
 */
export async function movedTo(text: string, latest: string): Promise<string> {
  if (!pinnedBySha(text)) return withVersion(text, actionRef(latest));
  const commit = await gh().rest<{ sha: string }>(`/repos/gfazioli/glancecard/commits/${encodeURIComponent(latest)}`);
  return withVersion(text, latest, commit.data.sha);
}

/** Whether a release is known to predate the year in review: a version before 1.1.0, or the `v0` tag. */
const beforeYear = (version: string | undefined) => /^v(?:0(?:\.\d+\.\d+)?|1\.0\.\d+)$/.test(version ?? "");

/**
 * The `uses:` line of the profile card's step, when that step draws the year and runs a release known to
 * predate 1.1.0, by its tag or, pinned by SHA, by the version in its comment; null otherwise. A branch, or a
 * SHA without a version, says nothing of its age. The other steps draw no year, so their pins never count.
 */
function oldYearPin(patched: Patched): string | null {
  if (!patched.year || patched.profileUses === undefined) return null;
  // Split on LF alone: a CRLF line keeps its CR, and the file its bytes.
  const line = patched.text.split("\n")[patched.profileUses] ?? "";
  const m = [...line.matchAll(GLANCECARD_STEP)][0];
  return m && beforeYear(COMMIT_SHA.test(m[2]) ? m[4]?.match(/v\d+\.\d+\.\d+/)?.[0] : m[2]) ? line : null;
}

/** Whether a patch must move the profile card's step on before it can draw the year (see `oldYearPin`). */
export const needsYearRelease = (patched: Patched) => oldYearPin(patched) !== null;

/**
 * The patch with the profile card's step moved to a release that draws the year, the way Update to v1 for Me
 * moves a pin: a tag to the latest release's major tag (`v1`), a commit SHA to the latest release's commit
 * with its version in a comment. Every other step keeps its pin. Without the latest release, a tag still
 * goes to `v1`; a SHA cannot be moved, and says so.
 */
export async function withYearRelease(patched: Patched, latest: string | null): Promise<Patched> {
  const line = oldYearPin(patched);
  if (line === null) return patched;
  const bySha = pinnedBySha(line);
  if (!latest && bySha)
    throw new Error(
      "Your profile card's step pins glancecard by commit to a release before 1.1.0, which draws no year in review, and GitHub did not say which release is the latest: check again in a moment",
    );
  const release = latest ?? FALLBACK_RELEASE;
  const lines = patched.text.split("\n");
  lines[patched.profileUses!] = await movedTo(line, release);
  const to = bySha ? `${release}'s commit` : actionRef(release);
  return {
    ...patched,
    text: lines.join("\n"),
    changes: [
      ...patched.changes,
      `Moved the profile card's step to ${to}: releases before 1.1.0 draw no year in review`,
    ],
  };
}
