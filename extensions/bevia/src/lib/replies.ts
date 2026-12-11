// Reading what the Bevia app says. Pure: no Raycast, no network. Nothing here composes, rewords or summarizes an
// answer: it relays Bevia's words and sorts them for display.

/** Shown when the World has nothing ready to answer from yet. */
const NOT_READY_LINE = "Bevia is still reading this World. Try again once it has finished its first pass.";

/** One call for the Bevia app's door. */
export function mcpCall(id: number, name: string, args: Record<string, unknown>): Record<string, unknown> {
  return { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } };
}

type Outcome = { ok: true; payload: Record<string, unknown>; text: string } | { ok: false; reason: string };

/** A refusal in Bevia's own words (a daily limit, no AI connected, and so on). */
function reasonOf(text: string): string {
  const t = text.trim();
  if (/^not available yet:/i.test(t)) return NOT_READY_LINE;
  try {
    const p = JSON.parse(t) as { refused?: unknown; allowance_refusal?: unknown; error?: unknown; message?: unknown };
    for (const v of [p.allowance_refusal, p.refused, p.message, p.error])
      if (typeof v === "string" && v.trim()) return v;
  } catch {
    /* a plain sentence */
  }
  return t || "Bevia turned the request down without a reason.";
}

function parse(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  try {
    return JSON.parse((fenced ? fenced[1] : text).trim());
  } catch {
    return null;
  }
}

/** One reading of a reply: its fields, or why there are none. */
export function read(rpc: unknown): Outcome {
  if (!rpc || typeof rpc !== "object") return { ok: false, reason: "Bevia sent no reply." };
  const r = rpc as { error?: { message?: string }; result?: Record<string, unknown> };
  if (r.error) return { ok: false, reason: reasonOf(r.error.message ?? "") };
  if (!r.result) return { ok: false, reason: "Bevia sent no reply." };
  const content = Array.isArray(r.result.content) ? (r.result.content as Array<{ type?: string; text?: string }>) : [];
  const text = content.find((c) => c?.type === "text" && typeof c.text === "string")?.text ?? "";
  if (r.result.isError === true) {
    return {
      ok: false,
      reason: /^unknown tool:/i.test(text)
        ? "This Bevia app is older than this extension. Update Bevia."
        : reasonOf(text),
    };
  }
  const s = r.result.structuredContent;
  const payload = s && typeof s === "object" && !Array.isArray(s) ? s : parse(text);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ok: true, payload: {}, text };
  return { ok: true, payload: payload as Record<string, unknown>, text };
}

const str = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);
const day = (x: string | null): string | null => (x ? x.slice(0, 10) : null);

function strings(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => str(typeof x === "string" ? x : (x as { text?: unknown })?.text))
    .filter((x): x is string => x !== null);
}

/** One piece of the record as Bevia hands it out: what it says, who said it, its source, and its dates. */
export interface Item {
  said: string;
  saidBy: string | null;
  source: string | null;
  ownDate: string | null;
  broughtIn: string | null;
  date: string | null;
}

export function items(v: unknown): Item[] {
  if (!Array.isArray(v)) return [];
  return (v as Array<Record<string, unknown>>)
    .filter((x) => x && str(x.said))
    .map((x) => ({
      said: str(x.said) as string,
      saidBy: str(x.said_by),
      source: str(x.source),
      ownDate: day(str(x.own_date)),
      broughtIn: day(str(x.brought_in)),
      date: day(str(x.date)),
    }));
}

/** The groups of pieces the record itself holds as disagreeing. */
export function disagreements(v: unknown): Item[][] {
  if (!Array.isArray(v)) return [];
  return (v as Array<{ between?: unknown }>).map((d) => items(d?.between)).filter((d) => d.length >= 2);
}

/** "said by, source, dates" for an item. Every date Bevia gives is shown; none is made up. */
export function fromLine(it: Item): string {
  const dates =
    it.ownDate || it.broughtIn
      ? [it.ownDate ? `dated ${it.ownDate}` : null, it.broughtIn ? `brought in ${it.broughtIn}` : null]
      : [it.date];
  return [it.saidBy ? `said by ${it.saidBy}` : null, it.source, ...dates].filter(Boolean).join(" · ");
}

// ── Markdown for the result page ──────────────────────────────────────

/** Text from the record shown as plain words: its own symbols never turn into formatting. */
const plain = (s: string): string => s.replace(/([\\`*_{}[\]<>#|~])/g, "\\$1").replace(/\s*\n+\s*/g, " ");

function itemMd(it: Item): string {
  const from = fromLine(it);
  return `- ${plain(it.said)}${from ? `  \n  *${plain(from)}*` : ""}`;
}
export const listMd = (list: Item[]): string => list.map(itemMd).join("\n");
export const groupsMd = (groups: Item[][]): string => groups.map((g) => listMd(g)).join("\n\n---\n\n");
export const linesMd = (lines: string[]): string => lines.map((l) => `- ${plain(l)}`).join("\n");
export const quoteMd = (s: string): string =>
  s
    .trim()
    .split("\n")
    .map((l) => `> ${plain(l)}`)
    .join("\n");

// ── Ask ───────────────────────────────────────────────────────────────

export interface Choice {
  label: string;
  value: unknown;
}
export type AskReply =
  | {
      kind: "answer";
      /** Bevia's own written answer, as it wrote it. Empty when it wrote none. */
      answer: string;
      /** Why no answer was written, in Bevia's words. */
      noAnswer: string | null;
      cited: Item[];
      general: string[];
      gaps: string[];
      sharper: string[];
      askBack: string | null;
    }
  | { kind: "clarify"; id: unknown; question: string; choices: Choice[]; attemptsUsed: number }
  | { kind: "unavailable"; reason: string };

export function askReply(rpc: unknown): AskReply {
  const out = read(rpc);
  if (!out.ok) return { kind: "unavailable", reason: out.reason };
  const p = out.payload;
  const cl = p.clarification as { id?: unknown; question?: unknown; choices?: unknown } | undefined;
  if (p.posture === "clarify" && cl && typeof cl === "object") {
    const choices = Array.isArray(cl.choices) ? (cl.choices as Array<{ label?: unknown; value?: unknown }>) : [];
    const used = (p.clarification_context as { attempts_used?: unknown } | undefined)?.attempts_used;
    return {
      kind: "clarify",
      id: cl.id,
      question: str(cl.question) ?? "",
      choices: choices.filter((c) => str(c.label)).map((c) => ({ label: str(c.label) as string, value: c.value })),
      attemptsUsed: typeof used === "number" ? used : 1,
    };
  }
  // Bevia's own sentences first, as in Obsidian and VS Code: the markdown answer is the full record an AI app reads, and
  // shown to a person it buries the answer under what was searched and held back (founder 2026-12-06, seen in Logseq).
  const sentences = strings((p.answer_prose as { sentences?: unknown } | undefined)?.sentences).join(" ");
  const answer = (sentences || null) ?? str(p.answer_plain) ?? str(p.answer_md) ?? "";
  const cited = items(p.cited);
  if (!answer && cited.length === 0 && !str(p.no_answer_reason) && Object.keys(p).length === 0) {
    return { kind: "unavailable", reason: out.text.trim() || "Bevia sent no reply." };
  }
  return {
    kind: "answer",
    answer,
    noAnswer: str(p.no_answer_reason) ?? str(p.message),
    cited,
    general: strings(p.general_said),
    gaps: strings(p.honest_gaps),
    sharper: strings(p.narrower_questions),
    askBack: str(p.ask_back),
  };
}

// ── Brief and Check ───────────────────────────────────────────────────

export type FoundReply =
  { kind: "found"; near: Item[]; disagreements: Item[][] } | { kind: "unavailable"; reason: string };

/** What a brief or a check reached. Bevia does not sort these into for and against, and neither does this. */
export function foundReply(rpc: unknown): FoundReply {
  const out = read(rpc);
  if (!out.ok) return { kind: "unavailable", reason: out.reason };
  const p = out.payload;
  return {
    kind: "found",
    near: items(p.related ?? p.items),
    disagreements: disagreements(p.recorded_disagreements),
  };
}

// ── Keep ──────────────────────────────────────────────────────────────

/** What a keep says on screen. */
export function keepLine(rpc: unknown): { ok: boolean; line: string } {
  const out = read(rpc);
  if (!out.ok) return { ok: false, line: out.reason };
  const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  if (n(out.payload.kept ?? out.payload.remembered) > 0) return { ok: true, line: "Kept in your World" };
  if (n(out.payload.skipped) > 0) return { ok: true, line: "Already kept in your World" };
  return { ok: false, line: "Nothing was kept." };
}

/** Who wrote a kept passage. Selecting text doesn't make someone its author, so a selection is kept only once the
 *  person says whose it is. */
export type KeepWho = "me" | "me_and_ai" | "someone_else";
export function keepTurnFor(who: KeepWho, name?: string): { speaker: string; declared_role: string } {
  if (who === "me_and_ai") return { speaker: "assistant", declared_role: "assistant" };
  if (who === "someone_else") {
    const n = (name ?? "").trim();
    return n ? { speaker: n, declared_role: "author" } : { speaker: "Someone else", declared_role: "other" };
  }
  return { speaker: "user", declared_role: "user" };
}

// ── Status and Worlds ─────────────────────────────────────────────────

export interface StatusReply {
  world: string | null;
  /** How much is waiting to be read; null when Bevia didn't count it. */
  waiting: number | null;
  countedAt: string | null;
  /** When the copy that answers come from was last made; null when there is none yet. */
  publishedAt: string | null;
  hasPublished: boolean;
  problem: string | null;
}

export function statusReply(rpc: unknown): StatusReply {
  const out = read(rpc);
  if (!out.ok) {
    return { world: null, waiting: null, countedAt: null, publishedAt: null, hasPublished: false, problem: out.reason };
  }
  const p = out.payload;
  const reading = (p.reading ?? null) as { turns_waiting?: unknown; counted_at?: unknown } | null;
  const published = (p.published ?? null) as { at?: unknown } | null;
  return {
    world: str(p.world),
    waiting: typeof reading?.turns_waiting === "number" ? reading.turns_waiting : null,
    countedAt: str(reading?.counted_at),
    publishedAt: str(published?.at),
    hasPublished: !!published,
    problem: null,
  };
}

/** The other Worlds this connection may open. Empty when it may open none, or may not switch at all. */
export function otherWorlds(rpc: unknown): string[] {
  const out = read(rpc);
  if (!out.ok) return [];
  const may = out.payload.may_open;
  return Array.isArray(may) ? may.filter((w): w is string => typeof w === "string" && w.trim() !== "") : [];
}
