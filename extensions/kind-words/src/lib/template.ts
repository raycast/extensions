import type { Occasion, Template } from "../types";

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

/** Throws with a readable message when a template breaks the authoring rules in docs/voice.md. */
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

function capitalizeSentences(text: string): string {
  return text.replace(/(^|[.?!]\s+)([a-z])/g, (_, lead: string, ch: string) => lead + ch.toUpperCase());
}

/**
 * Fills a template. Empty required slots render as BLANK; optional segments whose slot is empty are dropped.
 * Sentence starts are capitalized, so a slot value typed in lower case still reads correctly after a period.
 * A slot value that ends in a question mark drops the template's period after it.
 */
export function renderTemplate(text: string, values: Record<string, string | undefined>): string {
  const isFilled = (part: Part) => part.kind === "text" || cleanValue(values[part.key]).length > 0;
  const parts = parseTemplate(text).flatMap((node) => {
    if (node.kind !== "optional") return [node];
    return node.parts.every(isFilled) ? node.parts : [];
  });

  const out = parts
    .map((part, i) => {
      if (part.kind === "slot") return cleanValue(values[part.key]) || BLANK;
      const before = parts[i - 1];
      const afterQuestion = before?.kind === "slot" && cleanValue(values[before.key]).endsWith("?");
      return afterQuestion ? part.value.replace(/^\./, "") : part.value;
    })
    .join("");

  return capitalizeSentences(out.replace(/\s+/g, " ").trim());
}

export function hasBlanks(note: string): boolean {
  return note.includes(BLANK);
}
