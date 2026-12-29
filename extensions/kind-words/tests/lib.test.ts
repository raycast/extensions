import { describe, expect, it } from "vitest";
import { dailyIndex, pickFresh, remember } from "../src/lib/pick";
import { BLANK, checkTemplate, cleanValue, hasBlanks, parseTemplate, renderTemplate } from "../src/lib/template";
import { addressTo } from "../src/lib/text";
import { compliments } from "../src/data/compliments.schema";
import { templates } from "../src/data/templates.schema";
import type { Occasion } from "../src/types";

const thanks: Occasion = {
  id: "thanks",
  title: "Thank Them",
  hint: "Someone helped you.",
  slots: [
    { key: "did", label: "What They Did", placeholder: "covering my on-call shift" },
    { key: "result", label: "What It Changed", placeholder: "I made it to the recital", optional: true },
  ],
};

describe("renderTemplate", () => {
  const text = "Thanks for {did}.[ Because of you, {result}.]";

  it("fills required and optional slots", () => {
    expect(renderTemplate(text, { did: "covering my shift", result: "I slept" })).toBe(
      "Thanks for covering my shift. Because of you, I slept.",
    );
  });

  it("drops an optional segment when its slot is empty or whitespace", () => {
    expect(renderTemplate(text, { did: "covering my shift" })).toBe("Thanks for covering my shift.");
    expect(renderTemplate(text, { did: "covering my shift", result: "   " })).toBe("Thanks for covering my shift.");
  });

  it("shows a blank for an empty required slot", () => {
    expect(renderTemplate(text, {})).toBe(`Thanks for ${BLANK}.`);
    expect(hasBlanks(renderTemplate(text, {}))).toBe(true);
  });

  it("strips trailing punctuation from values so the template's punctuation wins", () => {
    expect(renderTemplate(text, { did: "covering my shift.", result: "I slept!" })).toBe(
      "Thanks for covering my shift. Because of you, I slept.",
    );
  });

  it("capitalizes a slot that starts a sentence", () => {
    expect(renderTemplate("You did it. {result}.", { result: "the launch went fine" })).toBe(
      "You did it. The launch went fine.",
    );
  });

  it("leaves mid-sentence capitals alone, so names survive", () => {
    expect(renderTemplate("Thanks for {did}.", { did: "helping Priya" })).toBe("Thanks for helping Priya.");
  });
});

describe("parseTemplate / checkTemplate", () => {
  it("rejects malformed syntax", () => {
    expect(() => parseTemplate("a [b [c]]")).toThrow(/nested/);
    expect(() => parseTemplate("a ]")).toThrow(/unmatched/);
    expect(() => parseTemplate("a {b")).toThrow(/unclosed/);
    expect(() => parseTemplate("a [b")).toThrow(/unclosed/);
    expect(() => parseTemplate("a {B C}")).toThrow(/invalid slot key/);
  });

  it("accepts a well-formed template", () => {
    expect(() =>
      checkTemplate({ id: "t", occasion: "thanks", text: "Thanks for {did}.[ {result}.]" }, thanks),
    ).not.toThrow();
  });

  it("requires every required slot exactly once", () => {
    expect(() => checkTemplate({ id: "t", occasion: "thanks", text: "Thanks." }, thanks)).toThrow(/appears 0 times/);
    expect(() => checkTemplate({ id: "t", occasion: "thanks", text: "Thanks {did} {did}." }, thanks)).toThrow(
      /appears 2 times/,
    );
  });

  it("keeps optional slots inside brackets and required slots outside", () => {
    expect(() => checkTemplate({ id: "t", occasion: "thanks", text: "Thanks {did}. {result}." }, thanks)).toThrow(
      /must sit inside/,
    );
    expect(() => checkTemplate({ id: "t", occasion: "thanks", text: "Thanks[ {did}]." }, thanks)).toThrow(
      /cannot sit inside/,
    );
  });

  it("rejects unknown slots and a leading slot", () => {
    expect(() => checkTemplate({ id: "t", occasion: "thanks", text: "Thanks {did} {who}." }, thanks)).toThrow(
      /unknown/,
    );
    expect(() => checkTemplate({ id: "t", occasion: "thanks", text: "{did} helped." }, thanks)).toThrow(/literal text/);
  });
});

describe("cleanValue", () => {
  it("normalizes whitespace and trailing punctuation", () => {
    expect(cleanValue("  covering \n my   shift ,. ")).toBe("covering my shift");
    expect(cleanValue(undefined)).toBe("");
  });
});

describe("addressTo", () => {
  it("prefixes a name and lowers an ordinary first word", () => {
    expect(addressTo("Sam", "Thanks for the notes.")).toBe("Sam, thanks for the notes.");
  });

  it("lowers a contraction", () => {
    expect(addressTo("Sam", "You've taught me a lot")).toBe("Sam, you've taught me a lot");
    expect(addressTo("Sam", "You’d do this well")).toBe("Sam, you’d do this well");
    expect(addressTo("Sam", "It's good to see you")).toBe("Sam, it's good to see you");
  });

  it("keeps I, contractions of I and acronyms", () => {
    expect(addressTo("Sam", "I learned a lot.")).toBe("Sam, I learned a lot.");
    expect(addressTo("Sam", "I'm glad you joined.")).toBe("Sam, I'm glad you joined.");
    expect(addressTo("Sam", "PR reviews from you are the best.")).toBe("Sam, PR reviews from you are the best.");
    expect(addressTo("Sam", "A's across the board")).toBe("Sam, A's across the board");
    expect(addressTo("Sam", "An's team loves you")).toBe("Sam, An's team loves you");
    expect(addressTo("Sam", "An’s team loves you")).toBe("Sam, An’s team loves you");
  });

  it("keeps the capital of a word that could be a name", () => {
    expect(addressTo("Sam", "Friday's demo was the clearest yet")).toBe("Sam, Friday's demo was the clearest yet");
    expect(addressTo("Sam", "Raycast works again.")).toBe("Sam, Raycast works again.");
  });

  it("lowers the first word of every line that ships", () => {
    const lines = [...compliments, ...templates].map((line) => line.text);
    const kept = lines.filter((text) => addressTo("Sam", text) === `Sam, ${text}`);
    expect(kept.filter((text) => !/^I('(d|ll|m|ve))? /.test(text))).toEqual([]);
  });

  it("ignores empty names and trailing commas", () => {
    expect(addressTo("  ", "Thanks.")).toBe("Thanks.");
    expect(addressTo(undefined, "Thanks.")).toBe("Thanks.");
    expect(addressTo("Sam,", "Thanks.")).toBe("Sam, thanks.");
  });
});

describe("pickFresh", () => {
  const items = ["a", "b", "c", "d"].map((id) => ({ id }));
  const first = () => 0;

  it("never returns the current item when there is a choice", () => {
    for (let i = 0; i < 50; i++) expect(pickFresh(items, [], "a")?.id).not.toBe("a");
  });

  it("avoids recently used items", () => {
    expect(pickFresh(items, ["a", "b", "c"], undefined, first)?.id).toBe("d");
  });

  it("falls back to the least recently used item when everything is recent", () => {
    expect(pickFresh(items, ["a", "b", "c", "d"], "a")?.id).toBe("d");
    expect(pickFresh(items, ["d", "c", "b", "a"], undefined)?.id).toBe("a");
  });

  it("handles empty and single-item pools", () => {
    expect(pickFresh([], [])).toBeUndefined();
    expect(pickFresh([{ id: "x" }], ["x"], "x")?.id).toBe("x");
  });
});

describe("shuffling with a full history", () => {
  it("goes through every item before repeating one", () => {
    const items = ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => ({ id }));
    let recent = items.map((item) => item.id);
    let current = pickFresh(items, recent)!.id;
    const shown = [current];
    while (shown.length < items.length) {
      recent = remember(recent, current);
      current = pickFresh(items, recent, current)!.id;
      shown.push(current);
    }
    expect(new Set(shown).size).toBe(items.length);
  });
});

describe("remember", () => {
  it("moves an id to the front, dedupes and caps", () => {
    expect(remember(["b", "a", "c"], "a", 3)).toEqual(["a", "b", "c"]);
    expect(remember(["a", "b", "c"], "d", 3)).toEqual(["d", "a", "b"]);
  });
});

describe("dailyIndex", () => {
  it("is stable within a day and in range", () => {
    const morning = new Date(2026, 10, 8, 7, 0);
    const night = new Date(2026, 10, 8, 23, 59);
    expect(dailyIndex(36, morning)).toBe(dailyIndex(36, night));
    for (let d = 1; d <= 60; d++) {
      const i = dailyIndex(36, new Date(2026, 0, d));
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(36);
    }
  });

  it("shows every question once before repeating, and never the same one two days running", () => {
    for (const length of [2, 7, 36, 37]) {
      const days = Array.from({ length }, (_, d) => dailyIndex(length, new Date(2027, 1, 1 + d)));
      expect(new Set(days).size, `length ${length}`).toBe(length);
      for (let d = 1; d < 400; d++) {
        const today = dailyIndex(length, new Date(2027, 0, d));
        expect(today, `length ${length}, day ${d}`).not.toBe(dailyIndex(length, new Date(2027, 0, d + 1)));
      }
    }
  });
});

describe("question marks in slots", () => {
  it("keeps a slot's own question mark instead of adding a period after it", () => {
    expect(
      renderTemplate("Good luck with {ahead}.[ {offer}.]", {
        ahead: "the demo",
        offer: "Want to run through it first?",
      }),
    ).toBe("Good luck with the demo. Want to run through it first?");
  });

  it("leaves the sender's own punctuation alone", () => {
    expect(renderTemplate("Thanks for {did}.", { did: "fixing user?.name" })).toBe("Thanks for fixing user?.name.");
  });
});
