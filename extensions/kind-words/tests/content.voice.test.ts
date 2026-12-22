import { describe, expect, it } from "vitest";
import { compliments } from "../src/data/compliments.schema";
import { prompts } from "../src/data/prompts.schema";
import { occasions, templates, templatesFor } from "../src/data/templates.schema";
import { BLANK, renderTemplate } from "../src/lib/template";

/** Phrases that read as machine-written or presumptuous. Each one fails the build when it appears in shipped copy. */
const BANNED: [string, RegExp][] = [
  ["em dash", /—/],
  ["spaced en dash", / – /],
  ["exclamation mark", /!/],
  ["not just", /\bnot just\b/i],
  ["it's not / isn't about", /\b(it'?s not|it is not|isn'?t about)\b/i],
  ["intensifier", /\b(genuinely|truly|deeply|incredibly|so much|really)\b/i],
  ["quiet", /\bquiet(ly)?\b/i],
  ["a little", /\ba little\b/i],
  ["grading tail", /,\s*(and that'?s|which is|which matters|and it shows)\b/i],
  ["comparison", /\b(rare|the rest of us|most people|unlike others)\b/i],
  ["therapy vocabulary", /\b(hold(ing)? space|show(ing)? up|safe space|journey|healing)\b/i],
  ["internet slang", /\b(vibes?|energy|main[- ]character)\b/i],
  ["consultant vocabulary", /\b(leverage|delve|tapestry|testament|elevate|foster|empower|resonate|seamless)\b/i],
];

type Line = { where: string; text: string };

function shippedLines(): Line[] {
  const lines: Line[] = [];
  for (const c of compliments) lines.push({ where: `compliment ${c.id}`, text: c.text });
  for (const o of occasions) {
    lines.push({ where: `occasion ${o.id} title`, text: o.title }, { where: `occasion ${o.id} hint`, text: o.hint });
    for (const s of o.slots) {
      lines.push({ where: `slot ${o.id}.${s.key} label`, text: s.label });
      lines.push({ where: `slot ${o.id}.${s.key} placeholder`, text: s.placeholder });
    }
  }
  for (const t of templates) lines.push({ where: `template ${t.id}`, text: t.text });
  for (const p of prompts) {
    lines.push({ where: `prompt ${p.id}`, text: p.text }, { where: `prompt ${p.id} context`, text: p.context });
    p.examples.forEach((e, i) => lines.push({ where: `prompt ${p.id} example ${i + 1}`, text: e }));
  }
  return lines;
}

describe("shipped copy sounds like a person wrote it", () => {
  const lines = shippedLines();

  it("has copy to check", () => {
    expect(lines.length).toBeGreaterThan(100);
  });

  for (const [name, pattern] of BANNED) {
    it(`has no ${name}`, () => {
      const hits = lines.filter((l) => pattern.test(l.text)).map((l) => `${l.where}: ${l.text}`);
      expect(hits).toEqual([]);
    });
  }

  it("keeps ready-made compliments short", () => {
    const long = compliments.filter((c) => c.text.length > 100).map((c) => `${c.id} (${c.text.length})`);
    expect(long).toEqual([]);
  });

  it("has no duplicate compliment text", () => {
    const texts = compliments.map((c) => c.text.toLowerCase());
    expect(new Set(texts).size).toBe(texts.length);
  });
});

describe("templates read cleanly", () => {
  for (const occasion of occasions) {
    const full = Object.fromEntries(occasion.slots.map((s) => [s.key, s.placeholder]));
    const requiredOnly = Object.fromEntries(
      occasion.slots.filter((s) => !s.optional).map((s) => [s.key, s.placeholder]),
    );

    it(`${occasion.id}: every template fills with placeholders, with and without optional slots`, () => {
      for (const t of templatesFor(occasion.id)) {
        for (const values of [full, requiredOnly]) {
          const note = renderTemplate(t.text, values);
          expect(note, t.id).not.toContain(BLANK);
          expect(note, t.id).not.toMatch(/\s[.,]|\s{2}|\.\./);
          expect(note.length, t.id).toBeLessThanOrEqual(260);
        }
      }
    });

    it(`${occasion.id}: has enough variety to shuffle`, () => {
      expect(templatesFor(occasion.id).length).toBeGreaterThanOrEqual(4);
    });
  }
});
