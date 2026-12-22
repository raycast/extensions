import { describe, expect, it } from "vitest";
import { cleanAIOutput, rewritePrompt, VOICE_RULES } from "../src/lib/ai";
import { eligible, truncate, type ComplimentItem } from "../src/lib/compliments";

const item = (id: string, over: Partial<ComplimentItem> = {}): ComplimentItem => ({
  id,
  text: id,
  tone: "warm",
  setting: "work",
  custom: false,
  ...over,
});

const items = [
  item("w"),
  item("g", { setting: "anyone" }),
  item("c", { setting: "close" }),
  item("p", { tone: "playful" }),
  item("mine", { setting: "close", custom: true }),
];

describe("eligible", () => {
  it("narrows the library by audience", () => {
    const ids = (audience: "work" | "general" | "all") =>
      eligible(items, { audience, tone: "any", hidden: [] }).map((c) => c.id);
    expect(ids("work")).toEqual(["w", "p"]);
    expect(ids("general")).toEqual(["w", "g", "p"]);
    expect(ids("all")).toEqual(["w", "g", "c", "p", "mine"]);
  });

  it("never offers a line the user wrote for someone close to a wider audience", () => {
    expect(eligible(items, { audience: "general", tone: "any", hidden: [] }).some((c) => c.id === "mine")).toBe(false);
  });

  it("filters by tone and drops hidden ids", () => {
    expect(eligible(items, { audience: "all", tone: "playful", hidden: [] }).map((c) => c.id)).toEqual(["p"]);
    expect(eligible(items, { audience: "all", tone: "any", hidden: ["w", "mine"] }).map((c) => c.id)).toEqual([
      "g",
      "c",
      "p",
    ]);
  });
});

describe("truncate", () => {
  it("leaves short text alone and ellipsizes long text", () => {
    expect(truncate("short", 10)).toBe("short");
    expect(truncate("a long sentence here", 10)).toBe("a long se…");
  });
});

describe("AI helpers", () => {
  it("puts every voice rule and the note into the rewrite prompt", () => {
    const prompt = rewritePrompt("Sam, thanks for covering my shift.");
    for (const rule of VOICE_RULES) expect(prompt).toContain(rule);
    expect(prompt.endsWith("Sam, thanks for covering my shift.")).toBe(true);
  });

  it("strips labels, wrapping quotes and em dashes from model output", () => {
    expect(cleanAIOutput('Note: "Thanks for covering my shift."')).toBe("Thanks for covering my shift.");
    expect(cleanAIOutput("“Thanks — it helped.”")).toBe("Thanks, it helped.");
    expect(cleanAIOutput('"Quick Info" was confusing, so thanks for renaming it to "Account Details".')).toBe(
      '"Quick Info" was confusing, so thanks for renaming it to "Account Details".',
    );
    expect(cleanAIOutput("Thanks for the help. — Sam")).toBe("Thanks for the help. Sam");
    expect(cleanAIOutput("Thanks for covering my shift.\n\n— Sam")).toBe("Thanks for covering my shift.\n\nSam");
    expect(cleanAIOutput("  Thanks.  ")).toBe("Thanks.");
  });
});
