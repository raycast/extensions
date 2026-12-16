// The setup: what is already on the viewer's GitHub, and the workflow, the README embeds and the
// one-paste prompt for a choice. The texts are glancecard's README blocks, rewritten by
// glancecard's own site editor (site/editor.js), then filled in with the viewer's login,
// repositories and the latest release, so they say what the website's editor says.
import {
  DARK_LOOKS,
  LIGHT,
  LIGHT_LOOKS,
  LOOKS,
  STARS,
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
import { CALENDARS, REPO_SECTIONS, THEME_NAMES, fileBases } from "glancecard";
import { gh, restOrNull, viewerLogin } from "./github";
import { DEPENDABOT, EMBED, PROMPT, README_VERSION, WORKFLOW } from "./templates";
import {
  drawingFor,
  drawsYear,
  firstStepInputs,
  isExpression,
  outDirFor,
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
  /**
   * The profile's year in review (`year: true`), in its card's looks; only with the profile: `true` after
   * the profile card in the README, `"alone"` in its place (the workflow still draws the profile card).
   */
  year: boolean | "alone";
  repos: string[];
  choice: Required<Pick<Choice, "mode" | "dark" | "light" | "look" | "calendar" | "stars" | "sections">> & {
    refresh: { often: "day" | "week"; utcHour: number; zone: string };
  };
}

/** What a card asks of the setup: itself among the cards, in its look, drawn its way. */
export interface SetupRequest {
  profile: boolean;
  /**
   * The year in review: `true` where the README already shows it (after the profile card when it is new),
   * `"after"` after the profile card, `"alone"` in its place.
   */
  year?: boolean | "after" | "alone";
  repo?: string;
  /**
   * The card's look and drawing; absent, the workflow's own for it, so only the year changes. The
   * year card has no stars chart, so it leaves the profile's as it is.
   */
  choice?: Pick<Setup["choice"], "mode" | "dark" | "light" | "look" | "calendar"> & { stars?: string };
  sections?: string[];
}

/**
 * The year a request asks for, against the setup's: `true` keeps it where it is (after the profile card when
 * it was off), `"after"` and `"alone"` place it, nothing leaves it as it is.
 */
export const askedYear = (asked: SetupRequest["year"], current: Setup["year"]): Setup["year"] =>
  asked === "after" ? true : asked === true ? current || true : (asked ?? current);

/** The year's three states, as the form and the views name them. */
export const yearState = (year: Setup["year"]) => (year === "alone" ? "alone" : year ? "after" : "off");

/** A glancecard step found in a workflow, read back into a Setup as far as it goes. */
export interface FoundWorkflow {
  path: string;
  url: string;
  text: string;
  version: string | null;
  steps: number;
  outDir: string;
  setup: Setup;
  /**
   * The step's inputs a whole new workflow does not keep, as `key: value`: a value the form cannot show (an
   * expression, a value the Action refuses), which the setup reads as the default, and an input the form has
   * no field for (`commit-message`, `out-dir`). Absent from a status cached by an older version.
   */
  unread?: string[];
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
  /**
   * Where the profile README shows the year in review, read only while the workflow draws it: beside the
   * profile card, on its own, or nowhere (no README, or no year card in it). Absent otherwise, and from a
   * status cached by an older version.
   */
  yearInReadme?: "beside" | "alone" | "none";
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
    const [runs, cards, readme] = await Promise.all([
      restOrNull<{
        workflow_runs: { conclusion: string | null; status: string; html_url: string; created_at: string }[];
      }>(`/repos/${repo}/actions/workflows/${file}/runs?per_page=1`),
      restOrNull<{ name: string; type: string }[]>(`/repos/${repo}/contents/${found.outDir}`),
      // The workflow is the same either way: only the README says the year stands alone.
      found.setup.year ? readProfileReadme((url) => restOrNull<{ path: string; content: string }>(url), repo) : null,
    ]);
    if (found.setup.year) {
      // The profile's own step may write to a folder of its own, after a step for the repositories.
      const profileDir = outDirFor(found.text, { kind: "profile", login });
      status.yearInReadme = (readme && yearInReadme(decode(readme.content), [found.outDir, profileDir])) ?? "none";
      if (status.yearInReadme === "alone") found.setup.year = "alone";
    }
    const run = runs?.workflow_runs[0];
    if (run) status.lastRun = { conclusion: run.conclusion, status: run.status, url: run.html_url, at: run.created_at };
    status.cards = (Array.isArray(cards) ? cards : [])
      .filter((c) => c.type === "file" && c.name.endsWith(".svg"))
      .map((c) => c.name);
  }
  return status;
}

/**
 * The README a profile shows, read with `read`: README.md at the root, and no other (GitHub's docs). `/readme`
 * is asked only for the same file in another case, since it prefers `.github/README.md` and takes any extension.
 */
export async function readProfileReadme<T extends { path: string }>(
  read: (url: string) => Promise<T | null>,
  repo: string,
  ref = "",
): Promise<T | null> {
  const exact = await read(`/repos/${repo}/contents/README.md${ref}`);
  if (exact) return exact;
  const any = await read(`/repos/${repo}/readme${ref}`);
  return any && /^readme\.md$/i.test(any.path) ? any : null;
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
  // How the first step draws, read as the patches read it: quotes, comments and blocks (`sections: |`) as YAML has them.
  const inputs = firstStepInputs(file);
  const read = (key: string) => inputs.get(key) || null;
  const theme = read("theme");
  const calendar = read("calendar");
  const stars = read("stars-chart");
  const zone = read("time-zone");
  const sectionList = read("sections");
  const sections = sectionList?.split(/[\s,]+/).filter(Boolean) ?? [];
  // What a whole new workflow does not keep of the step: a value the form cannot show (an expression, a value
  // the Action refuses), read as the default, and an input the form has no field for (`commit-message`).
  const unread: string[] = [];
  const notKept = (key: string, value: string) => unread.push(`${key}: ${value.replace(/\s*\n\s*/g, " ")}`);
  const cannotShow = (key: string, value: string | null, shown: (value: string) => unknown) => {
    if (value !== null && !shown(value)) notKept(key, value);
  };
  cannotShow("year", read("year"), (v) => /^(?:true|false)$/i.test(v));
  cannotShow("theme", theme, showsThemes);
  cannotShow("calendar", calendar, calendarOf);
  cannotShow("stars-chart", stars, starsChart);
  // The Action reads `all` alone, or section names as they are spelled.
  const allSections = sections.length === 1 && sections[0] === "all";
  cannotShow("sections", sectionList, () => allSections || sections.every((s) => REPO_SECTIONS.includes(s)));
  cannotShow("time-zone", zone, validZone);
  // An expression (`${{ vars.REPOS }}`) is no list of repositories the form can show.
  const reposValue = read("repos");
  cannotShow("repos", reposValue, (v) => !isExpression(v));
  for (const [key, value] of inputs) if (value && !FORM_INPUTS.includes(key)) notKept(key, value);
  // `@v0.9.0`, or a SHA with its version in a comment: `@<sha> # v0.9.0`.
  const ref = first.slice("gfazioli/glancecard@".length).match(/^([^\s#"']+)["']?(?:\s*#\s*(v[\d.]+))?/);
  // A block (`|`, `|-`, `>`…, a comment after it or after a repository), or one line.
  const reposBlock = first.match(
    /^\s*repos:[ \t]*[|>][-+]?[ \t]*(?:#.*)?\n((?:[ \t]+[^\s:#]+\/[^\s:#]+[ \t]*(?:#.*)?\n?)+)/m,
  )?.[1];
  const reposLine = input("repos");
  const repos = isExpression(reposValue ?? "")
    ? []
    : reposBlock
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
          theme: theme ?? "both",
          calendar: calendar ?? "chart",
          stars: stars ?? "steps",
          sections: "all",
        }),
        // `all` is the Action's default, the same as no line.
        sections: sections.filter((s) => REPO_SECTIONS.includes(s)),
        refresh: {
          often: weekday && weekday !== "*" ? "week" : "day",
          utcHour: Number.isInteger(Number(hour)) ? Number(hour) : 5,
          zone: validZone(zone) ?? defaultZone,
        },
      },
    },
    unread,
  };
}

/** The step inputs a whole new workflow writes from the form; it leaves out every other. */
const FORM_INPUTS = ["profile", "year", "repos", "theme", "calendar", "stars-chart", "sections", "time-zone"];

/** The themes a `theme` input draws, as the Action reads it; null when it names something else (an expression). */
function themesOf(value: string): string[] | null {
  try {
    return parseThemes(value);
  } catch {
    return null;
  }
}

/** The look a theme name draws: `dark` and `light` are Midnight and Daylight. */
const lookOf = (theme: string) => (theme === "dark" ? "midnight" : theme === "light" ? LIGHT : theme);

/** The files a list of themes writes, each with the look it is drawn in: what a README's embed sees. */
const drawnFiles = (themes: string[]) =>
  fileNames("card", themes)
    .map(([theme, file]) => `${file} ${lookOf(theme)}`)
    .sort()
    .join(",");

/**
 * Whether the form shows a `theme` input as it is: its choice writes the same files in the same looks.
 * It cannot say them all (`dark, light, halloween`, `light, dark`, `midnight, daylight`).
 */
function showsThemes(value: string): boolean {
  const themes = themesOf(value);
  return themes !== null && drawnFiles(themes) === drawnFiles(plan(choiceOfTheme(value)).themes);
}

/** A `calendar` input as the Action reads it, in any case; null when it names none. */
const calendarOf = (value: string) => CALENDARS.find((c) => c === value.trim().toLowerCase()) ?? null;

/** A `stars-chart` input as the Action reads it, in any case; null when it names none. */
const starsChart = (value: string) => STARS.find((s) => s === value.trim().toLowerCase()) ?? null;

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

/**
 * A workflow step's drawing as the editor's choice, as far as it maps onto one: the Action reads the inputs
 * in any case (`GRID`, `Bars`), and one the editor has no name for (an expression) is its default.
 */
export const choiceOfDrawing = (d: Drawing): Omit<Setup["choice"], "sections" | "refresh"> => ({
  ...choiceOfTheme(d.theme),
  calendar: calendarOf(d.calendar) === "grid" ? "grid" : "chart",
  stars: starsChart(d.stars) ?? "steps",
});

/** The editor's choice for a `theme` input, as far as it maps onto one. */
function choiceOfTheme(value: string | null): Pick<Setup["choice"], "mode" | "dark" | "light" | "look"> {
  const names = (value ?? "both")
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean)
    .flatMap((n) => (n === "both" ? ["dark", "light"] : [n]));
  const named = names.map(lookOf);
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
    // The year in review comes with the profile card only.
    year: setup.profile && setup.year,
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

/** The workflow file for a setup, with the viewer's login and repositories and the latest release pinned. */
export function buildWorkflow(setup: Setup, login: string, version: string): string {
  const p = planOf(setup);
  const apart = profileApart(setup);
  // Apart, the year goes with the profile into its own step.
  let out = pin(workflow(WORKFLOW, apart ? { ...p, year: null } : p), version);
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
  return placeCard(out, { kind: "profile", login, year: Boolean(p.year) }, want).text;
}

export const dependabotFile = () => `${DEPENDABOT}\n`;

/** The entry alone, for a `dependabot.yml` that already has its `version` and `updates`. */
export const dependabotEntry = () =>
  `${DEPENDABOT.split("\n")
    .slice(DEPENDABOT.split("\n").indexOf("updates:") + 1)
    .join("\n")}\n`;

/** The embed for one card's files, as the README writes it, pointing under `prefix`; with the plan's year, the year card after it. */
function embedAt(p: Plan, prefix: string, base: string, alt: string): string {
  // One pass over the template's own placeholders, so a substituted path (a repository named "year…") is never rewritten again.
  return embed(EMBED, p)
    .replace(/glancecard\/(your-repo|year)/g, (_, name: string) => `${prefix}${name === "year" ? "year" : base}`)
    .replace("your-repo at a glance", alt);
}

/**
 * The profile README's embed, and with the plan's year the year in review's after it, or alone in its place:
 * the cards sit beside it, so the paths are relative.
 */
export function profileEmbed(p: Plan, login: string, outDir = "glancecard"): string {
  if (p.year && p.yearAlone) return embedAt({ ...p, year: null }, `${outDir}/`, "year", `${login}'s year in review`);
  const text = embedAt(p, `${outDir}/`, "profile", `${login}'s GitHub activity`);
  return p.year ? swap(text, "your-login's year in review", `${login}'s year in review`) : text;
}

/** A repository README's embed: the cards live in the profile repository, so the paths are raw URLs. */
export function repositoryEmbed(
  p: Plan,
  full: string,
  base: string,
  home: { login: string; branch: string; outDir?: string },
) {
  const prefix = `https://raw.githubusercontent.com/${profileRepo(home.login)}/${home.branch}/${home.outDir ?? "glancecard"}/`;
  // The year card goes after the profile card only.
  return embedAt({ ...p, year: null }, prefix, base, `${full.split("/")[1]} at a glance`);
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
  const themes = themesOf(theme);
  if (!themes) return p;
  const isLight = (t: string) => t === "light" || LIGHT_LOOKS.includes(t);
  const dark = themes.find((t) => !isLight(t));
  const light = themes.find(isLight);
  return {
    ...p,
    themes,
    embed: dark && light ? { picture: true, dark, light } : { picture: false, look: themes[0] },
  };
}

/** The plan with the year in review as the patched workflow draws it, for the profile card's embed: alone, or after it. */
const withYear = (p: Plan, patched: Patched, alone: boolean): Plan => ({
  ...p,
  year: patched.year ? "true" : null,
  // Only with the year: a repository card's plan has none.
  yearAlone: (Boolean(patched.year) && alone) || undefined,
});

/** The change a card's request makes to a workflow the viewer has; throws when the workflow cannot take it. */
export function cardPatch(workflow: FoundWorkflow, request: SetupRequest, login: string): CardPatch {
  const card: CardRef = request.repo
    ? { kind: "repo", full: request.repo }
    : { kind: "profile", login, year: request.year === undefined ? undefined : Boolean(request.year) };
  const alone = askedYear(request.year, workflow.setup.year) === "alone";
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
    return { card, patched, plan: withYear(withThemes(p, drawn.theme), patched, alone) };
  }
  const want = {
    theme: p.theme ?? "both",
    calendar: p.calendar ?? "chart",
    // A request without a stars chart (the year card's) keeps the step's as written, an expression included.
    stars: request.choice?.stars === undefined && drawn ? drawn.stars : (p.stars ?? "steps"),
    sections: p.sections ?? "all",
  };
  const patched = placeCard(workflow.text, card, want);
  return { card, patched, plan: withYear(p, patched, alone) };
}

/** The file name a repository's cards get in a step drawing `repos`: its name, or owner-name when another shares it. */
export const fileBase = (repos: string[], full: string) => fileBases(repos).get(full) ?? full.split("/")[1];

/** The README's one-paste prompt for a coding agent, for the setup. It sets up the profile card always, so it is offered only with it. */
export function buildPrompt(setup: Setup, version: string): string {
  const p = planOf(setup);
  const out = pin(prompt(PROMPT, p), version);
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

/** What became of a README's cards of one kind: one more, one fewer, rewritten, or as they were. */
export type CardChange = "added" | "removed" | "updated" | "same";

function cardChange(before: string[] | null, after: string[] | null): CardChange {
  const [b, a] = [before ?? [], after ?? []];
  if (a.length !== b.length) return a.length > b.length ? "added" : "removed";
  return a.every((card, i) => card === b[i]) ? "same" : "updated";
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The themes a card's file name may end with, and the credit line under an embed.
const THEMES_SOURCE = THEME_NAMES.map(escapeRegExp).join("|");
const CREDIT = `(?:<br>)?(?:[ \\t]*\\n?[ \\t]*<sub>Made with <a href="https://github\\.com/gfazioli/glancecard">glancecard</a>[^\\n]*?</sub>)?`;

/** glancecard's profile and year cards in a README, as a `<picture>` or an `<img>`, in its folder or one of `outDirs`. */
function readmeCards(outDirs: (string | undefined)[]) {
  const known = outDirs.filter((d): d is string => Boolean(d));
  const dirs = [...new Set([...known, "glancecard"])].map(escapeRegExp).join("|");
  // The profile's cards only: `profile.svg`, or `profile-<theme>.svg`; a repository's card may start with "profile" too.
  const card = (name: string) => `(?:${dirs})/${name}(?:-(?:${THEMES_SOURCE}))?\\.svg\\b`;
  const pictureOf = (file: string) =>
    `<picture>(?:(?!</picture>)[\\s\\S])*?["/]${file}(?:(?!</picture>)[\\s\\S])*</picture>`;
  const imgOf = (file: string) => `<img [^>\\n]*src="(?:[^"\\n]*/)?${file}[^>\\n]*>`;
  return {
    card,
    pictureOf,
    imgOf,
    profile: `${pictureOf(card("profile"))}|${imgOf(card("profile"))}`,
    // The running year's card only: a `year-<YYYY>` one is that year's, kept on purpose.
    year: `${pictureOf(card("year"))}|${imgOf(card("year"))}`,
  };
}

/** Where a README shows the year in review: the running year's card beside a profile card, on its own, or nowhere. */
export function yearInReadme(readme: string, outDirs: (string | undefined)[] = []): "beside" | "alone" | null {
  const cards = readmeCards(outDirs);
  if (!new RegExp(cards.year).test(readme)) return null;
  return new RegExp(cards.profile).test(readme) ? "beside" : "alone";
}

/**
 * A README with the profile card's embed: as it is when the embed is already there, the embed in
 * place of an older glancecard embed of the profile (a `<picture>` or an `<img>` of a card in
 * glancecard's folder or one of `outDirs`, with its credit line), or at the end. A year card the README
 * shows apart from the profile card keeps its place: it becomes the embed's year card there. One it shows
 * without the profile card takes the embed's year card alone, or, for an embed with the profile card, the
 * whole embed. `how` says where the embed went (the profile card's place, the year card's, the end);
 * `profile` and `year` say what became of each card, for the words that announce the change.
 */
export function withProfileEmbed(
  readme: string,
  embedText: string,
  outDirs: (string | undefined)[] = [],
): { text: string; how: "kept" | "replaced" | "year" | "added"; profile: CardChange; year: CardChange } {
  const cards = readmeCards(outDirs);
  // The year in review right after it (`year.svg`, `year-<theme>.svg`, `year-2026-<theme>.svg`) is part of it.
  const yearCard = cards.card("year(?:-\\d{4})?");
  const year = `(?:<br>[ \\t]*\\n?[ \\t]*(?:${cards.pictureOf(yearCard)}|${cards.imgOf(yearCard)}))?`;
  const picture = new RegExp(`${cards.pictureOf(cards.card("profile"))}${year}${CREDIT}`);
  const img = new RegExp(`${cards.imgOf(cards.card("profile"))}${year}${CREDIT}`);
  const found = readme.match(picture) ?? readme.match(img);
  const runningYear = new RegExp(cards.year);
  // Every card of a kind, before and after: a README may show two (one left behind by an older version).
  const everyProfile = new RegExp(cards.profile, "g");
  const everyYear = new RegExp(cards.year, "g");
  const result = (text: string, how: "kept" | "replaced" | "year" | "added") => ({
    text,
    how,
    profile: cardChange(readme.match(everyProfile), text.match(everyProfile)),
    year: cardChange(readme.match(everyYear), text.match(everyYear)),
  });
  const embedsProfile = new RegExp(cards.profile).test(embedText);
  // The year card alone is kept only where no profile card stands beside it: the pair's tail is the same text.
  if (readme.includes(embedText) && (embedsProfile || !found)) return result(readme, "kept");
  const newYear = embedText.match(runningYear)?.[0];
  const shownYear = runningYear.test(readme);
  // An embed with the profile card goes where the README shows the year in review on its own.
  const target = found ?? (embedsProfile ? readme.match(new RegExp(`(?:${cards.year})${CREDIT}`)) : null);
  // A year card the README shows apart from the profile card, or without it, keeps its place and takes the
  // embed's; the profile card's place gets the rest.
  const apart = newYear !== undefined && shownYear && !(target && runningYear.test(target[0]));
  let text: string;
  if (target?.index !== undefined) {
    const head = readme.slice(0, target.index);
    const tail = readme.slice(target.index + target[0].length);
    if (apart && !embedsProfile) {
      // The year on its own, its card apart: the profile card goes, with the blank lines around it.
      text = head ? `${head.replace(/\n*$/, "\n")}${tail.replace(/^\n*/, "\n")}` : tail.replace(/^\n*/, "");
    } else {
      // Apart, the embed loses its year card and the line break after it.
      const yearAndBreak = new RegExp(`(?:${runningYear.source})<br>[ \\t]*\\n?`);
      text = head + (apart ? embedText.replace(yearAndBreak, "") : embedText) + tail;
    }
  } else if (apart) {
    text = readme;
  } else {
    return result(`${readme.replace(/\s+$/, "")}\n\n${embedText}\n`, "added");
  }
  if (apart && newYear) text = text.replace(runningYear, () => newYear);
  return result(text, text === readme ? "kept" : found ? "replaced" : "year");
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
