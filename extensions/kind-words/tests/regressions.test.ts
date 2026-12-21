import { beforeEach, describe, expect, it, vi } from "vitest";

/** In-memory LocalStorage whose reads and writes yield, so interleaved updates would actually interleave. */
const store = new Map<string, string>();
const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
vi.mock("@raycast/api", () => ({
  LocalStorage: {
    getItem: async (key: string) => {
      await tick();
      return store.get(key);
    },
    setItem: async (key: string, value: string) => {
      await tick();
      store.set(key, value);
    },
    removeItem: async (key: string) => {
      store.delete(key);
    },
  },
}));

const { updateJSON, readJSON } = await import("../src/lib/storage");
const { answersFrom, templateForDraft, valuesFor, fieldId } = await import("../src/lib/note");
const { templatesFor } = await import("../src/data/templates.schema");
const { renderTemplate } = await import("../src/lib/template");
const { addressTo } = await import("../src/lib/text");

beforeEach(() => store.clear());

describe("updateJSON", () => {
  it("keeps both of two concurrent prepends", async () => {
    await Promise.all([
      updateJSON<string[]>("k", [], (list) => ["a", ...list]),
      updateJSON<string[]>("k", [], (list) => ["b", ...list]),
    ]);
    expect((await readJSON<string[]>("k", [])).sort()).toEqual(["a", "b"]);
  });

  it("keeps going after a failed update", async () => {
    await expect(
      updateJSON<string[]>("k", [], () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await updateJSON<string[]>("k", [], (list) => ["c", ...list]);
    expect(await readJSON<string[]>("k", [])).toEqual(["c"]);
  });
});

describe("kind note drafts", () => {
  it("keeps answers per occasion so an apology doesn't reuse a thank-you's facts", () => {
    const answers = { [fieldId("thanks", "did")]: "covering my on-call shift" };
    expect(valuesFor("thanks", answers).did).toBe("covering my on-call shift");
    expect(valuesFor("repair", answers).did).toBe("");
  });

  it("restores only per-occasion field ids from a draft", () => {
    expect(answersFrom({ occasion: "thanks", name: "Sam", note: "x", thanks_did: "a", bogus_did: "b" })).toEqual({
      thanks_did: "a",
    });
  });

  it("recognizes a generated note so it keeps following the fields after restore", () => {
    const template = templatesFor("thanks")[0];
    const answers = { thanks_did: "covering my on-call shift" };
    const note = addressTo("Sam", renderTemplate(template.text, valuesFor("thanks", answers)));
    const draft = { occasion: "thanks", name: "Sam", note, ...answers };
    expect(templateForDraft(draft, "thanks", answers)?.id).toBe(template.id);
  });

  it("treats a hand-edited note as edited", () => {
    const answers = { thanks_did: "covering my on-call shift" };
    const draft = { occasion: "thanks", name: "Sam", note: "Sam, you saved my week.", ...answers };
    expect(templateForDraft(draft, "thanks", answers)).toBeUndefined();
  });
});
