import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.mock("@raycast/api", () => ({
  LocalStorage: {
    getItem: async (key: string) => store.get(key),
    setItem: async (key: string, value: string) => void store.set(key, value),
    removeItem: async (key: string) => void store.delete(key),
  },
}));

const getNoteTemplates = (await import("../src/tools/get-note-templates")).default;
const getCompliments = (await import("../src/tools/get-compliments")).default;
const getGratitudePrompt = (await import("../src/tools/get-gratitude-prompt")).default;
const { compliments } = await import("../src/data/compliments.schema");
const { prompts } = await import("../src/data/prompts.schema");
const { OCCASIONS } = await import("../src/types");
const manifest = (await import("../package.json")).default;

beforeEach(() => store.clear());

describe("get-note-templates", () => {
  it("returns every occasion when none or an unknown one is asked for", async () => {
    expect((await getNoteTemplates({})).occasions.map((o) => o.id)).toEqual([...OCCASIONS]);
    expect((await getNoteTemplates({ occasion: "birthday" })).occasions).toHaveLength(OCCASIONS.length);
  });

  it("returns one occasion with its slots, templates and the voice rules", async () => {
    const result = await getNoteTemplates({ occasion: "repair" });
    expect(result.occasions.map((o) => o.id)).toEqual(["repair"]);
    expect(result.occasions[0].templates.length).toBeGreaterThanOrEqual(4);
    expect(result.occasions[0].slots.some((s) => s.optional)).toBe(true);
    expect(result.voiceRules.length).toBeGreaterThan(0);
  });
});

describe("get-compliments", () => {
  it("returns five distinct compliments by default and clamps the count", async () => {
    const five = await getCompliments({});
    expect(five).toHaveLength(5);
    expect(new Set(five.map((c) => c.text)).size).toBe(5);
    expect(await getCompliments({ count: 50 })).toHaveLength(10);
    expect(await getCompliments({ count: 0 })).toHaveLength(1);
  });

  it("copes with no input and with a count that isn't a number", async () => {
    expect(await getCompliments(undefined)).toHaveLength(5);
    expect(await getCompliments({ count: Number.NaN })).toHaveLength(5);
    expect(await getCompliments({ count: null as unknown as number })).toHaveLength(5);
    expect((await getNoteTemplates(undefined)).occasions).toHaveLength(OCCASIONS.length);
    expect(await getGratitudePrompt(undefined)).toHaveProperty("question");
  });

  it("filters by audience and tone", async () => {
    const work = await getCompliments({ audience: "work", tone: "playful", count: 10 });
    expect(work).toHaveLength(10);
    expect(work.every((c) => c.for === "work" && c.tone === "playful")).toBe(true);
  });

  it("leaves out hidden compliments", async () => {
    const workIds = compliments.filter((c) => c.setting === "work" && c.tone === "warm").map((c) => c.id);
    store.set("hidden", JSON.stringify(workIds.slice(1)));
    const result = await getCompliments({ audience: "work", tone: "warm", count: 10 });
    expect(result.map((c) => c.text)).toEqual([compliments.find((c) => c.id === workIds[0])!.text]);
  });

  it("applies the audience to the user's own compliments", async () => {
    const own = {
      id: "custom-1",
      text: "You make the best soup",
      tone: "warm",
      setting: "close",
      createdAt: "2026-12-21T00:00:00.000Z",
    };
    store.set("custom-compliments", JSON.stringify([own]));
    store.set("hidden", JSON.stringify(compliments.map((c) => c.id)));
    expect(await getCompliments({ audience: "work" })).toEqual([]);
    expect(await getCompliments({ audience: "all" })).toEqual([
      { text: own.text, tone: "warm", for: "close", writtenByUser: true },
    ]);
  });

  it("does not suggest hidden lines when the hidden list cannot be read", async () => {
    store.set("hidden", "{}");
    await expect(getCompliments({})).rejects.toThrow(/hidden/);
    expect(store.get("hidden")).toBe("{}");
  });
});

describe("get-gratitude-prompt", () => {
  it("filters by kind and avoids recently answered questions", async () => {
    const people = prompts.filter((p) => p.kind === "person");
    store.set("recent:prompts", JSON.stringify(people.slice(1).map((p) => p.id)));
    const result = await getGratitudePrompt({ kind: "person" });
    expect(result).toMatchObject({ id: people[0].id, kind: "person" });
  });

  it("returns a question, a hint and example answers", async () => {
    const result = await getGratitudePrompt({ kind: "experience" });
    expect(result).toMatchObject({ kind: "experience" });
    expect("question" in result && result.question.endsWith("?")).toBe(true);
  });
});

describe("evals in package.json", () => {
  const tools = manifest.tools.map((tool) => tool.name);

  it("mocks and expects a tool the extension has", () => {
    for (const { input, mocks, expected } of manifest.ai.evals) {
      expect(input).toContain(`@${manifest.name}`);
      const mocked = Object.keys(mocks);
      expect(mocked).toHaveLength(1);
      expect(tools).toContain(mocked[0]);
      const calls = expected.flatMap((e) => ("callsTool" in e && e.callsTool ? [e.callsTool.name] : []));
      expect(calls.filter((name) => name !== mocked[0])).toEqual([]);
    }
  });

  it("mocks compliments the library still has", () => {
    const texts = new Set(compliments.map((c) => c.text));
    const mocked = manifest.ai.evals.flatMap((e) => ("get-compliments" in e.mocks ? e.mocks["get-compliments"] : []));
    expect(mocked?.length).toBeGreaterThan(0);
    for (const compliment of mocked ?? []) expect(texts).toContain(compliment.text);
  });
});
