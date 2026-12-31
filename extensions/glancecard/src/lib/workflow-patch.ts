// One card moved into place in a workflow the viewer already has, by editing its text: the
// file keeps its comments, its other steps, its pins and its quoting, and only the lines that
// carry the card change. A card is drawn by the step that names it (`profile:` or a line of
// `repos:`), in that step's theme and options; to draw it another way it leaves its step and
// joins one already drawing that way, or a new step after the last, written like the others.

/** How a step draws its cards: what changes their files or their drawing. */
export interface Drawing {
  /** The `theme` input, `both` when absent. */
  theme: string;
  calendar: string;
  stars: string;
  /** The `sections` input, in the card's order; `all` when absent. */
  sections: string;
}

export type CardRef =
  | {
      kind: "profile";
      login: string;
      /** The year in review, drawn by the profile's step (`year: true`): wanted or not; absent, as the step has it. */
      year?: boolean;
    }
  | { kind: "repo"; full: string };

export interface Patched {
  text: string;
  /** What was done, one sentence each, for the viewer. */
  changes: string[];
  /** The step's `out-dir`, for the embed's paths. */
  outDir: string;
  /** For the profile card: whether its own step draws the year in review once patched. */
  year?: boolean;
  /** For the profile card: the line of its own step's `uses:`, the one pin the year may have to move. */
  profileUses?: number;
}

/** A card placed: the index of the step that draws it now, and of the step it left when that step is still there. */
interface Placed extends Patched {
  at: number;
  left: number | null;
}

interface Entry {
  key: string;
  start: number;
  end: number;
  /** The inline value, quotes and comment stripped; for a block, its lines. */
  value: string;
  block: string[] | null;
}

interface Step {
  start: number;
  end: number;
  dash: number;
  usesLine: number;
  withLine: number;
  keyIndent: number;
  entries: Entry[];
  /** Its job, as the count of `steps:` lines up to its own: steps of one job run together, and lines above it may move. */
  job: number;
  /** Whether the step has an `if:` of its own, so runs only when that holds. */
  conditional: boolean;
}

const indentOf = (line: string) => line.length - line.trimStart().length;
const blank = (line: string) => line.trim() === "";
const comment = (line: string) => line.trimStart().startsWith("#");
const STEPS = /^\s*steps:\s*(?:#.*)?$/;
// A step's own `uses:` line: a commented-out one is no step.
const GLANCECARD = /^\s*(?:-\s+)?uses:\s*["']?gfazioli\/glancecard@/;

/** A one-line value as YAML reads it: a double-quoted one with its escapes, a single-quoted one with `''`, a plain one up to its comment. */
function inlineValue(raw: string): string {
  const v = raw.trim();
  const double = v.match(/^"((?:[^"\\]|\\.)*)"/);
  if (double) {
    try {
      return JSON.parse(`"${double[1]}"`);
    } catch {
      // An escape YAML has and JSON has not (`\x41`): the text as written.
      return double[1];
    }
  }
  const single = v.match(/^'((?:[^']|'')*)'/);
  if (single) return single[1].replaceAll("''", "'");
  return v.replace(/\s+#.*$/, "").trim();
}

/** Every step that uses glancecard, with its inputs. */
function parseSteps(lines: string[]): Step[] {
  const steps: Step[] = [];
  lines.forEach((line, i) => {
    if (!GLANCECARD.test(line)) return;
    // The step begins at the `- ` line at or above its `uses:`.
    let start = i;
    while (start >= 0 && !/^\s*-\s/.test(lines[start])) start--;
    if (start < 0) return;
    const dash = indentOf(lines[start]);
    // A comment belongs to the step while the next line that is not one is still the step's.
    const inStep = (k: number) => {
      let n = k;
      while (n < lines.length && (blank(lines[n]) || comment(lines[n]))) n++;
      return n < lines.length && indentOf(lines[n]) > dash;
    };
    let end = start + 1;
    while (
      end < lines.length &&
      (blank(lines[end]) || indentOf(lines[end]) > dash || (comment(lines[end]) && inStep(end)))
    )
      end++;
    while (end > start + 1 && blank(lines[end - 1])) end--;

    let withLine = -1;
    for (let j = start; j < end; j++) if (/^\s*(?:-\s+)?with:\s*(?:#.*)?$/.test(lines[j])) withLine = j;
    const entries: Entry[] = [];
    let keyIndent = dash + 4;
    let withEnd = end;
    if (withLine >= 0) {
      // The `with:` block ends where a line comes back to its key's column (an `env:` after it, say).
      const withColumn = lines[withLine].indexOf("with:");
      withEnd = withLine + 1;
      while (
        withEnd < end &&
        (blank(lines[withEnd]) || comment(lines[withEnd]) || indentOf(lines[withEnd]) > withColumn)
      )
        withEnd++;
      const first = lines.slice(withLine + 1, withEnd).find((l) => !blank(l) && !comment(l));
      keyIndent = first ? indentOf(first) : withColumn + 2;
      for (let j = withLine + 1; j < withEnd; j++) {
        const m = lines[j].match(/^(\s*)([A-Za-z0-9_-]+):\s*(.*)$/);
        if (!m || m[1].length !== keyIndent) continue;
        let e = j + 1;
        while (e < withEnd && (blank(lines[e]) || indentOf(lines[e]) > keyIndent)) e++;
        while (e > j + 1 && blank(lines[e - 1])) e--;
        const isBlock = /^[|>][-+]?\s*(?:#.*)?$/.test(m[3].trim());
        const block = isBlock
          ? lines
              .slice(j + 1, e)
              .map((l) => l.trim())
              .filter((l) => l && !l.startsWith("#"))
              .map((l) => l.replace(/\s+#.*$/, ""))
          : null;
        entries.push({ key: m[2], start: j, end: e, value: isBlock ? block!.join("\n") : inlineValue(m[3]), block });
      }
    }
    let jobLine = start;
    while (jobLine >= 0 && !(STEPS.test(lines[jobLine]) && indentOf(lines[jobLine]) < dash)) jobLine--;
    const job = lines.slice(0, jobLine + 1).filter((l) => STEPS.test(l)).length;
    const conditional = lines
      .slice(start, end)
      .some((l, k) => !(withLine >= 0 && start + k > withLine && start + k < withEnd) && /^\s*(?:-\s+)?if:/.test(l));
    steps.push({ start, end, dash, usesLine: i, withLine, keyIndent, entries, job, conditional });
  });
  return steps;
}

const get = (s: Step, key: string) => s.entries.find((e) => e.key === key) ?? null;
/** The folder a step writes its cards to. */
const outDirOf = (s: Step) => get(s, "out-dir")?.value || "glancecard";
const listOf = (s: Step, key: string) => {
  const e = get(s, key);
  if (!e) return [];
  return (e.block ?? e.value.split(/[\s,]+/)).map((v) => v.trim()).filter(Boolean);
};

const SECTION_ORDER = ["hero", "tiles", "activity", "stars", "rhythm", "code", "commits", "releases", "contributors"];

/** A theme input as the set of files it writes: `both` is dark and light, order does not matter. */
const themeKey = (value: string) =>
  [
    ...new Set(
      value
        .toLowerCase()
        .split(/[\s,]+/)
        .filter(Boolean)
        .flatMap((v) => (v === "both" ? ["dark", "light"] : [v])),
    ),
  ]
    .sort()
    .join(",");

const sectionsKey = (value: string) => {
  const list = value.split(/[\s,]+/).filter(Boolean);
  if (!list.length || list.includes("all") || SECTION_ORDER.every((s) => list.includes(s))) return "all";
  return SECTION_ORDER.filter((s) => list.includes(s)).join(",");
};

function drawingOf(s: Step): Drawing {
  return {
    theme: get(s, "theme")?.value || "both",
    calendar: get(s, "calendar")?.value || "chart",
    stars: get(s, "stars-chart")?.value || "steps",
    sections: get(s, "sections")?.value || "all",
  };
}

/** Whether a step draws a card the way asked: the profile card ignores the repository sections but needs its stars. */
function draws(s: Step, want: Drawing, kind: CardRef["kind"]): boolean {
  const have = drawingOf(s);
  if (
    themeKey(have.theme) !== themeKey(want.theme) ||
    !same(have.calendar, want.calendar) ||
    !same(have.stars, want.stars)
  )
    return false;
  if (kind === "profile") return sectionsKey(have.sections) === "all";
  return sectionsKey(have.sections) === sectionsKey(want.sections);
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const holds = (s: Step, card: CardRef) =>
  card.kind === "profile"
    ? same(get(s, "profile")?.value ?? "", card.login) ||
      /github\.repository_owner/.test(get(s, "profile")?.value ?? "")
    : listOf(s, "repos").some((r) => same(r, card.full));

const name = (card: CardRef) => (card.kind === "profile" ? "the profile card" : card.full);

/** Whether a step draws the profile's year in review: the Action reads `year` as a boolean. */
const hasYear = (s: Step) => /^true$/i.test(get(s, "year")?.value ?? "");

/**
 * `lines` with the step's `year: true` right under its `profile:` line, as glancecard's README writes
 * it, or without a `year` line. The Action refuses `year` in a step without `profile`, so it goes
 * wherever the profile card goes.
 */
function setYear(lines: string[], s: Step, on: boolean): string[] {
  if (!on) return hasYear(s) ? setInput(lines, s, "year", null) : lines;
  if (hasYear(s)) return lines;
  const e = get(s, "year");
  const profile = get(s, "profile");
  if (e || !profile) return setInput(lines, s, "year", "true");
  return [...lines.slice(0, profile.end), `${" ".repeat(s.keyIndent)}year: true`, ...lines.slice(profile.end)];
}

const yearChange = (on: boolean) =>
  on ? "Added the year in review beside the profile card" : "Took the year in review out of the profile card's step";

/**
 * `lines` with the step's `key` set to `value` (one line), or removed when `value` is null; an input already
 * set to `value` keeps its line, quotes and comment included.
 */
function setInput(lines: string[], s: Step, key: string, value: string | null): string[] {
  const e = get(s, key);
  const line = (v: string) => `${" ".repeat(s.keyIndent)}${key}: ${yamlValue(v)}`;
  if (e?.value === value) return lines;
  if (e) return [...lines.slice(0, e.start), ...(value === null ? [] : [line(value)]), ...lines.slice(e.end)];
  if (value === null) return lines;
  const at = s.entries.length ? Math.max(...s.entries.map((x) => x.end)) : s.withLine + 1;
  return [...lines.slice(0, at), line(value), ...lines.slice(at)];
}

/** A line's trailing comment, with the space before it, or "". */
const trailingComment = (line: string) => line.match(/\s+#.*$/)?.[0] ?? "";

/**
 * `lines` with `full` added to the step's `repos`, line by line: the block keeps its comments,
 * and a one-line list becomes a block that keeps the line's comment.
 */
function addRepo(lines: string[], s: Step, full: string): string[] {
  const e = get(s, "repos");
  const pad = " ".repeat(s.keyIndent);
  if (!e) return setInput(lines, s, "repos", full);
  if (e.block) {
    const item = lines.slice(e.start + 1, e.end).find((l) => !blank(l) && !comment(l));
    const itemPad = " ".repeat(item ? indentOf(item) : s.keyIndent + 2);
    return [...lines.slice(0, e.end), `${itemPad}${full}`, ...lines.slice(e.end)];
  }
  const block = [
    `${pad}repos: |${trailingComment(lines[e.start])}`,
    ...[...listOf(s, "repos"), full].map((r) => `${pad}  ${r}`),
  ];
  return [...lines.slice(0, e.start), ...block, ...lines.slice(e.end)];
}

/** `lines` without `full` in the step's `repos`, the other lines and comments as they were; the input goes with its last one. */
function removeRepo(lines: string[], s: Step, full: string): string[] {
  const e = get(s, "repos");
  if (!e) return lines;
  const others = listOf(s, "repos").filter((r) => !same(r, full));
  if (!others.length) return setInput(lines, s, "repos", null);
  if (e.block) {
    const at = lines.findIndex(
      (l, j) => j > e.start && j < e.end && !comment(l) && same(l.trim().replace(/\s+#.*$/, ""), full),
    );
    return at < 0 ? lines : [...lines.slice(0, at), ...lines.slice(at + 1)];
  }
  const line = `${" ".repeat(s.keyIndent)}repos: ${others.join(", ")}${trailingComment(lines[e.start])}`;
  return [...lines.slice(0, e.start), line, ...lines.slice(e.end)];
}

/** Whether an input's value is a GitHub expression (`${{ … }}`), which only GitHub reads. */
export const isExpression = (value: string) => value.includes("${{");

/**
 * A value as one YAML line takes it, and `inlineValue` reads it back: a block's lines joined by spaces (the Action
 * splits lists on either, and a folded block reads so), then as it is when plain YAML reads it the same (the looks,
 * sections and names the form writes), double-quoted otherwise, so an expression kept from the workflow (`'fix: '`
 * in it) stays one value.
 */
function yamlValue(value: string): string {
  const line = value.replace(/\s*\n\s*/g, " ").trim();
  return /^[A-Za-z0-9][\w .,/-]*$/.test(line) ? line : JSON.stringify(line);
}

/** `lines` without the step, nor the comment lines right above it, which were about it. */
function removeStep(lines: string[], s: Step): string[] {
  let from = s.start;
  while (from > 0 && comment(lines[from - 1]) && indentOf(lines[from - 1]) === s.dash) from--;
  return [...lines.slice(0, from), ...lines.slice(s.end)];
}

/** The inputs a new step copies from the first one: the ones every step must agree on. */
const SHARED = ["time-zone", "out-dir", "commit-message", "token", "allow-private", "commit"];

/** A new step drawing `card` the way asked, written like `last`, with the `shared` input lines of the card's step. */
function newStep(lines: string[], last: Step, card: CardRef, want: Drawing, shared: string[]): string[] {
  const dash = " ".repeat(last.dash);
  const pad = " ".repeat(last.dash + 4);
  const uses = lines[last.usesLine].trim().replace(/^-\s+/, "");
  const out = [`${dash}- ${uses}`, `${dash}  with:`];
  out.push(card.kind === "profile" ? `${pad}profile: ${card.login}` : `${pad}repos: ${card.full}`);
  if (themeKey(want.theme) !== themeKey("both")) out.push(`${pad}theme: ${yamlValue(want.theme)}`);
  if (want.calendar !== "chart") out.push(`${pad}calendar: ${yamlValue(want.calendar)}`);
  if (want.stars !== "steps") out.push(`${pad}stars-chart: ${yamlValue(want.stars)}`);
  if (card.kind === "repo" && sectionsKey(want.sections) !== "all")
    out.push(`${pad}sections: ${yamlValue(want.sections)}`);
  for (const line of shared) out.push(`${pad}${line}`);
  return out;
}

/** The workflow's glancecard steps, when every one of them is a step this edits safely. */
function editableSteps(lines: string[]): Step[] {
  const all = parseSteps(lines);
  if (!all.length) throw new Error("No glancecard step was found in the workflow");
  // A step written `with: { … }` on one line, or without `with:`, is not one this edits safely.
  if (all.some((s) => s.withLine < 0))
    throw new Error(
      "A glancecard step's inputs are not a `with:` block of their own lines: edit the workflow by hand, or start over",
    );
  return all;
}

/**
 * The workflow with `card` drawn the way `want` says. A card already drawn that way leaves the
 * text as it is; otherwise it leaves its step (the step goes when it draws nothing else) and
 * joins a step that draws that way, or a new one after the last.
 */
function place(text: string, card: CardRef, want: Drawing): Placed {
  // A file saved with CRLF keeps them.
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  let lines = text.split(/\r?\n/);
  const changes: string[] = [];
  let all = editableSteps(lines);
  // The result, with the folder the card is written to: its own step's, once it is placed.
  const placed = (at: number, left: number | null = null): Placed => ({
    text: lines.join(eol),
    changes,
    outDir: outDirOf(parseSteps(lines)[at]),
    at,
    left,
  });

  const current = all.find((s) => holds(s, card));
  if (current && draws(current, want, card.kind)) return placed(all.indexOf(current));

  // A card moves only within its job, and never into a step that runs on a condition of its own.
  const reference = current ?? all[0];
  // Read before any line moves: the inputs every step of the card must agree on.
  const shared = SHARED.map((key) => get(reference, key))
    .filter((e): e is Entry => Boolean(e && !e.block))
    .map((e) => lines[e.start].trim());
  // A repository joins no step whose `repos` is an expression: a list of names cannot take one more.
  const joinable = (s: Step) =>
    s.job === reference.job &&
    !s.conditional &&
    draws(s, want, card.kind) &&
    (card.kind === "repo" ? !isExpression(get(s, "repos")?.value ?? "") : !get(s, "profile"));
  const alone =
    current &&
    (card.kind === "repo"
      ? listOf(current, "repos").length === 1 && !get(current, "profile")
      : !listOf(current, "repos").length);
  // A step drawing this card alone is redrawn where it is, its comments and place kept.
  if (current && alone && !all.some((s) => s !== current && joinable(s))) {
    const index = all.indexOf(current);
    const inputs: [string, string | null][] = [
      ["theme", themeKey(want.theme) === themeKey("both") ? null : want.theme],
      ["calendar", want.calendar === "chart" ? null : want.calendar],
      ["stars-chart", want.stars === "steps" ? null : want.stars],
    ];
    if (card.kind === "repo") inputs.push(["sections", sectionsKey(want.sections) === "all" ? null : want.sections]);
    for (const [key, value] of inputs) lines = setInput(lines, parseSteps(lines)[index], key, value);
    changes.push(`Redrew the step that draws only ${name(card)}: ${want.theme}`);
    return placed(index);
  }

  // Out of a conditional step, the card would run without its condition, or with another's.
  if (current?.conditional) {
    throw new Error(
      `${name(card)} is drawn by a step with an \`if:\` of its own: change its look in the workflow by hand`,
    );
  }

  // The step the card leaves keeps its place among the steps unless it goes: nothing before it moves.
  let left: number | null = null;
  if (current) {
    const others =
      card.kind === "repo" ? listOf(current, "repos").filter((r) => !same(r, card.full)) : listOf(current, "repos");
    const keepsProfile = card.kind === "repo" && Boolean(get(current, "profile"));
    if (!others.length && !keepsProfile) {
      lines = removeStep(lines, current);
      changes.push(`Removed the step that drew only ${name(card)}`);
    } else {
      lines =
        card.kind === "profile" ? setInput(lines, current, "profile", null) : removeRepo(lines, current, card.full);
      changes.push(`Took ${name(card)} out of the step drawing ${drawingOf(current).theme}`);
      left = all.indexOf(current);
    }
    all = parseSteps(lines);
  }

  const target = all.find(joinable);
  if (target) {
    lines =
      card.kind === "profile" ? setInput(lines, target, "profile", card.login) : addRepo(lines, target, card.full);
    changes.push(`Added ${name(card)} to the step drawing ${drawingOf(target).theme}`);
    return placed(all.indexOf(target), left);
  }
  // After the last glancecard step of the card's job, its shared inputs (out-dir, time-zone…) from the card's step.
  const ofJob = all.filter((s) => s.job === reference.job);
  const last = ofJob[ofJob.length - 1] ?? all[all.length - 1];
  lines = [...lines.slice(0, last.end), ...newStep(lines, last, card, want, shared), ...lines.slice(last.end)];
  changes.push(`Added a step drawing ${name(card)} in ${want.theme}`);
  return placed(all.indexOf(last) + 1, left);
}

/**
 * The workflow with `card` drawn the way `want` says (see `place`), and for the profile card its year in
 * review where the profile is: as asked, or as its own step had it; any other step, another profile's
 * included, stays as it is. The Action stops at a `year` without a `profile`, so the step the profile
 * left loses its `year` line, and the step it is in gets it under `profile:`.
 */
export function placeCard(text: string, card: CardRef, want: Drawing): Patched {
  const { at, left, ...placed } = place(text, card, want);
  if (card.kind !== "profile") return placed;
  const own = parseSteps(text.split(/\r?\n/)).find((s) => holds(s, card));
  const had = Boolean(own && hasYear(own));
  const on = card.year ?? had;
  // setYear moves lines within a step, never steps: the indices hold.
  let lines = placed.text.split(/\r?\n/);
  if (left !== null) lines = setYear(lines, parseSteps(lines)[left], false);
  lines = setYear(lines, parseSteps(lines)[at], on);
  const out = lines.join(text.includes("\r\n") ? "\r\n" : "\n");
  const changes = on === had ? placed.changes : [...placed.changes, yearChange(on)];
  return { ...placed, text: out, changes, year: on, profileUses: parseSteps(lines)[at].usesLine };
}

/**
 * The profile's year in review turned on or off as `card.year` says, in the step that draws the profile: the
 * one line under `profile:`, the profile's look and step as they are, conditional or sharing its step with
 * repositories drawn their own way. Null when no step draws the profile, which `placeCard` then adds.
 */
export function yearInPlace(text: string, card: Extract<CardRef, { kind: "profile" }>): Patched | null {
  const lines = text.split(/\r?\n/);
  const all = editableSteps(lines);
  const own = all.find((s) => holds(s, card));
  if (!own) return null;
  const had = hasYear(own);
  const on = card.year ?? had;
  const out = setYear(lines, own, on);
  return {
    text: out.join(text.includes("\r\n") ? "\r\n" : "\n"),
    changes: on === had ? [] : [yearChange(on)],
    outDir: outDirOf(own),
    year: on,
    profileUses: parseSteps(out)[all.indexOf(own)].usesLine,
  };
}

/** The folder the step that draws `card` writes to; undefined when no step draws it. */
export function outDirFor(text: string, card: CardRef): string | undefined {
  const step = parseSteps(text.split(/\r?\n/)).find((s) => holds(s, card));
  return step && outDirOf(step);
}

/** How the step that draws `card` draws it, or the first glancecard step when none does; null without a step. */
export function drawingFor(text: string, card: CardRef): Drawing | null {
  const all = parseSteps(text.split(/\r?\n/));
  const step = all.find((s) => holds(s, card)) ?? all[0];
  return step ? drawingOf(step) : null;
}

/** The first glancecard step's inputs, each as written (quotes and comments off, a block's lines joined by newlines). */
export function firstStepInputs(text: string): Map<string, string> {
  const inputs = new Map<string, string>();
  for (const e of parseSteps(text.split(/\r?\n/))[0]?.entries ?? []) if (!inputs.has(e.key)) inputs.set(e.key, e.value);
  return inputs;
}

/** Whether the workflow draws the profile's year in review: a step with the profile and `year: true`. */
export const drawsYear = (text: string) => parseSteps(text.split(/\r?\n/)).some((s) => get(s, "profile") && hasYear(s));

/** The repositories of the step that draws `card`, which name its files; empty when no step does. */
export function reposBeside(text: string, card: CardRef): string[] {
  const step = parseSteps(text.split(/\r?\n/)).find((s) => holds(s, card));
  return step ? listOf(step, "repos") : [];
}

/** The lines that changed, with two of context, as a unified diff's body. */
export function lineDiff(before: string, after: string): string {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  // Longest common subsequence: workflows are a few hundred lines at most.
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops: { sign: " " | "-" | "+"; line: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      ops.push({ sign: " ", line: a[i++] });
      j++;
    } else if (j < b.length && (i >= a.length || dp[i][j + 1] >= dp[i + 1][j])) ops.push({ sign: "+", line: b[j++] });
    else ops.push({ sign: "-", line: a[i++] });
  }
  const keep = ops.map((_, k) => ops.slice(Math.max(0, k - 2), k + 3).some((o) => o.sign !== " "));
  const out: string[] = [];
  ops.forEach((o, k) => {
    if (keep[k]) out.push(`${o.sign} ${o.line}`);
    else if (keep[k - 1]) out.push("  …");
  });
  return out.join("\n");
}
