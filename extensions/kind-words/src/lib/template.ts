import type { Occasion, Template } from "../types";
import { capitalize, lowerOpener } from "./text";

/** Shown in place of a required slot the sender hasn't filled yet. Sending is blocked while it remains. */
export const BLANK = "___";

type Part = { kind: "text"; value: string } | { kind: "slot"; key: string };
type Node = Part | { kind: "optional"; parts: Part[] };

/** Parses `Thanks for {did}.[ Because of you, {result}.]` into text, slot and optional-segment nodes. */
export function parseTemplate(text: string): Node[] {
  const nodes: Node[] = [];
  let segment: Part[] | null = null;
  let i = 0;
  const push = (part: Part) => (segment ? segment.push(part) : nodes.push(part));

  while (i < text.length) {
    const ch = text[i];
    if (ch === "[") {
      if (segment) throw new Error(`nested "[" at ${i}`);
      segment = [];
      i++;
    } else if (ch === "]") {
      if (!segment) throw new Error(`unmatched "]" at ${i}`);
      nodes.push({ kind: "optional", parts: segment });
      segment = null;
      i++;
    } else if (ch === "{") {
      const end = text.indexOf("}", i);
      if (end === -1) throw new Error(`unclosed "{" at ${i}`);
      const key = text.slice(i + 1, end);
      if (!/^[a-z][a-zA-Z0-9]*$/.test(key)) throw new Error(`invalid slot key "${key}"`);
      push({ kind: "slot", key });
      i = end + 1;
    } else if (ch === "}") {
      throw new Error(`unmatched "}" at ${i}`);
    } else {
      let j = i;
      while (j < text.length && !"[]{}".includes(text[j])) j++;
      push({ kind: "text", value: text.slice(i, j) });
      i = j;
    }
  }
  if (segment) throw new Error(`unclosed "["`);
  return nodes;
}

/** Throws with a readable message when a template breaks the slot rules: required slots appear once, optional ones sit inside [ ]. */
export function checkTemplate(template: Template, occasion: Occasion): void {
  const where = `template ${template.id}`;
  let nodes: Node[];
  try {
    nodes = parseTemplate(template.text);
  } catch (error) {
    throw new Error(`${where}: ${(error as Error).message}`);
  }

  if (nodes[0]?.kind !== "text" || nodes[0].value.trim().length === 0) {
    throw new Error(`${where}: must start with literal text so a name can be prefixed`);
  }

  const slots = new Map(occasion.slots.map((s) => [s.key, s]));
  const counts = new Map<string, number>();
  const count = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);

  for (const node of nodes) {
    if (node.kind === "slot") {
      const slot = slots.get(node.key);
      if (!slot) throw new Error(`${where}: unknown slot {${node.key}}`);
      if (slot.optional) throw new Error(`${where}: optional slot {${node.key}} must sit inside [ ]`);
      count(node.key);
    } else if (node.kind === "optional") {
      const inner = node.parts.filter((p): p is Extract<Part, { kind: "slot" }> => p.kind === "slot");
      if (inner.length === 0) throw new Error(`${where}: [ ] segment has no slot`);
      for (const part of inner) {
        const slot = slots.get(part.key);
        if (!slot) throw new Error(`${where}: unknown slot {${part.key}}`);
        if (!slot.optional) throw new Error(`${where}: required slot {${part.key}} cannot sit inside [ ]`);
        count(part.key);
      }
    }
  }

  for (const slot of occasion.slots) {
    const n = counts.get(slot.key) ?? 0;
    if (!slot.optional && n !== 1) throw new Error(`${where}: required slot {${slot.key}} appears ${n} times`);
    if (slot.optional && n > 1) throw new Error(`${where}: optional slot {${slot.key}} appears ${n} times`);
  }
}

/** Trims, collapses whitespace and drops trailing punctuation, since templates supply their own. */
export function cleanValue(value: string | undefined): string {
  return (value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s.,;:!]+$/, "");
}

const lowerWord = (text: string, word: RegExp) => text.replace(word, (match) => match.toLowerCase());

/**
 * Fills a template. Empty required slots render as BLANK; optional segments whose slot is empty are dropped.
 * Only the case of a slot's first word changes, to suit where it lands in the sentence.
 */
export function renderTemplate(text: string, values: Record<string, string | undefined>): string {
  const isFilled = (part: Part) => part.kind === "text" || cleanValue(values[part.key]).length > 0;
  const parts = parseTemplate(text).flatMap((node) => {
    if (node.kind !== "optional") return [node];
    return node.parts.every(isFilled) ? node.parts : [];
  });

  let out = "";
  for (const part of parts) {
    if (part.kind === "text") {
      // A slot that ends in a question mark needs no period after it.
      out += out.endsWith("?") ? part.value.replace(/^\./, "") : part.value;
      continue;
    }
    const value = cleanValue(values[part.key]);
    if (!value) out += BLANK;
    else if (/(^|[.?!]\s+)$/.test(out)) out += capitalize(value);
    // A verb always follows "I can" and "I'll", so its capital can't belong to a name.
    else if (/\bI( can|'ll) $/.test(out)) out += lowerWord(value, /^[A-Z][a-z]+\b/);
    // "Thanks for Covering", but "Welcome to Boeing".
    else if (/\b(for|into|on|regret|with) $/.test(out)) out += lowerWord(lowerOpener(value), /^[A-Z][a-z]+ing\b/);
    else out += lowerOpener(value);
  }
  return out.replace(/\s+/g, " ").trim();
}

export function hasBlanks(note: string): boolean {
  return note.includes(BLANK);
}
