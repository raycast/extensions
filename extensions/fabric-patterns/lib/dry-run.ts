// Raycast AI runs (ISC-125): fabric renders the whole prompt with --dry-run (pattern, strategy,
// context, variables and the fetched input, a YouTube transcript included) and Raycast's model answers
// it. Pure, so the parse is bun-testable against captured real dry runs (test/fixtures/dryrun-*.txt).
//
// fabric 1.4.585 prints: `Dry run: …` / `System:` / system text / `User:` / input / blank /
// `Options:` / `Model: …`, `Temperature: …` … / blank / `Dry run: Fake response…`.
// The system text is fabric's own (no pattern, strategy, context or custom file holds a bare `User:`
// line: `rg -x` over all four folders, 2026-12-02), so it ends at the first `User:` line. The input
// can hold anything, and fabric's `Options:` block always comes after it, so the input ends at the
// last `Options:` block.

import type { RunSpec } from "./argv";

/** The spec fabric renders for a Raycast AI run or preview: nothing that names or tunes a model. */
export const renderOnly = (spec: RunSpec): RunSpec => ({
  ...spec,
  model: undefined,
  vendor: undefined,
  thinking: undefined,
  search: false,
});

/** The longest rendered prompt sent to Raycast AI. */
export const MAX_PROMPT_CHARS = 200_000;
/** How the system and user parts become AI.ask's one prompt string (it has no system role). */
export const PROMPT_JOIN = "\n\n---\n\n";

export type Rendered = { ok: true; system: string; user: string; temperature?: number } | { ok: false; error: string };

const OPTIONS = "\n\nOptions:\n";
/** Named in a parse failure, so a fabric upgrade that changed the preview is easy to spot. */
const CHECKED_WITH = "(the format checked with fabric 1.4.585)";

/**
 * `piped` is the text sent to fabric on stdin, when there was one. A pattern can hold bare `User:`
 * lines of its own (an example dialogue), so the split is the `User:` line after which fabric's echo
 * equals that text (fabric trims it). With no known text (fabric fetched a URL or transcript), only a
 * preview with exactly one `User:` line is read; more is refused, never guessed.
 */
export function parseDryRun(stdout: string, piped?: string): Rendered {
  const lines = stdout.split("\n");
  const sys = lines.indexOf("System:");
  const opts = stdout.lastIndexOf(OPTIONS);
  // Every `User:` line after System:, with the offset where the text after it starts.
  const users: { line: number; after: number }[] = [];
  let offset = 0;
  lines.forEach((l, i) => {
    offset += l.length + 1;
    if (sys >= 0 && i > sys && l === "User:" && offset - 1 <= opts) users.push({ line: i, after: offset });
  });
  if (sys < 0 || !lines.slice(sys + 1).includes("User:"))
    return { ok: false, error: `fabric's preview had no System and User parts to send ${CHECKED_WITH}.` };
  if (!users.length)
    return { ok: false, error: `fabric's preview had no Options block after the input ${CHECKED_WITH}.` };
  const echoed = (u: { after: number }) => stdout.slice(u.after, opts).replace(/\n+$/, "");
  const want = piped?.trim();
  const split =
    (want !== undefined ? users.find((u) => echoed(u).trim() === want) : undefined) ??
    (users.length === 1 ? users[0] : undefined);
  if (!split)
    return {
      ok: false,
      error: `fabric's preview has more than one User: line, so where the input starts is unclear. Pick another model for this run.`,
    };
  const system = lines
    .slice(sys + 1, split.line)
    .join("\n")
    .trim();
  const user = echoed(split);
  const temp = /^Temperature: ([0-9.]+)$/m.exec(stdout.slice(opts));
  const temperature = temp ? Number(temp[1]) : undefined;
  return {
    ok: true,
    system,
    user,
    ...(temperature !== undefined && !Number.isNaN(temperature) ? { temperature } : {}),
  };
}

/** The one string AI.ask receives and its creativity (fabric's temperature; both run 0–2), or why not. */
export function raycastPrompt(
  stdout: string,
  piped?: string,
): { ok: true; prompt: string; creativity?: number } | { ok: false; error: string } {
  const r = parseDryRun(stdout, piped);
  if (!r.ok) return r;
  const prompt = r.system ? `${r.system}${PROMPT_JOIN}${r.user}` : r.user;
  if (prompt.length > MAX_PROMPT_CHARS)
    return {
      ok: false,
      error: `The prompt is ${prompt.length.toLocaleString()} characters; Raycast AI runs take at most ${MAX_PROMPT_CHARS.toLocaleString()}.`,
    };
  return { ok: true, prompt, ...(r.temperature !== undefined ? { creativity: r.temperature } : {}) };
}
