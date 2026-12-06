import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runJxa } from "../../src/lib/native/jxa";
import { setPdfMetadata } from "../../src/lib/pdf/kit";
import { MAKE_TEST_PDF } from "../../src/lib/pdf/scripts";
import {
  planFromRules,
  planPrompt,
  planToWorkflow,
  PLAN_SYSTEM,
  safeFolder,
  validatePlan,
} from "../../src/lib/intelligence/plan";
import {
  type AiSettings,
  type Completer,
  completerFor,
  extractJson,
  isLocalUrl,
} from "../../src/lib/intelligence/providers";
import {
  classifyByRules,
  cleanTitle,
  dateFromText,
  extractiveSummary,
  suggestFolders,
  suggestNames,
  summarize,
  titleFromText,
} from "../../src/lib/intelligence/smart";
import { validateWorkflow } from "../../src/lib/workflows/engine";
import { tempDir } from "../helpers";

const HOME = homedir();
const settings = (over: Partial<AiSettings> = {}): AiSettings => ({
  provider: "rules",
  sendContents: false,
  ollamaModel: "llama3.2",
  ollamaUrl: "http://127.0.0.1:11434",
  baseUrl: "https://api.example.com/v1",
  model: "m",
  ...over,
});
const fake = (answer: unknown, remote = false): Completer & { calls: string[] } => {
  const calls: string[] = [];
  return {
    id: "openai",
    label: "Fake AI",
    remote,
    calls,
    complete: async (_s, user) => {
      calls.push(user);
      return typeof answer === "string" ? answer : JSON.stringify(answer);
    },
  };
};
const kinds = (p: ReturnType<typeof planFromRules>) => p.steps.map((s) => s.type);

describe("plans from plain words (no AI)", () => {
  const folder = join(HOME, "Downloads");

  it("understands moves, filters and destinations", () => {
    const p = planFromRules("Move PDFs older than 30 days to Archive", { folder });
    expect(p.folder).toBe(folder);
    expect(p.steps).toEqual([
      { type: "move", destination: join(folder, "Archive"), when: { kinds: ["PDFs"], olderThanDays: 30 } },
    ]);
    const inv = planFromRules("put invoices into Documents/Invoices", { folder });
    expect(inv.steps[0]).toMatchObject({
      type: "move",
      destination: join(folder, "Documents/Invoices"),
      when: { nameContains: "invoice" },
    });
    expect(planFromRules("move screenshots to ~/Pictures/Shots", { folder }).steps[0]).toMatchObject({
      destination: join(HOME, "Pictures/Shots"),
      when: { kinds: ["Images"], nameContains: "screenshot" },
    });
  });

  it("chains several requests and finds the folder", () => {
    const p = planFromRules(
      "Organize my Downloads folder, put invoices into Finance, optimize images larger than 5 MB, and show me duplicate files",
      { folder: join(HOME, "Desktop") },
    );
    expect(p.folder).toBe(folder);
    expect(kinds(p)).toEqual(["move", "convert"]);
    expect(p.steps[1]).toMatchObject({
      conversionId: "image:optimize",
      when: { kinds: ["Images"], minBytes: 5_000_000 },
    });
    expect(p.extras).toEqual(["find-duplicates"]);
    expect(p.summary).toMatch(/^I'll move to .*Finance, then optimize images, then find duplicates\.$/);
  });

  it("converts, resizes, zips, renames, reviews and checksums", () => {
    const f = join(HOME, "x");
    expect(planFromRules("convert screenshots to png", { folder: f }).steps[0]).toMatchObject({
      type: "convert",
      conversionId: "image:png",
    });
    expect(planFromRules("resize photos to 1200px", { folder: f }).steps[0]).toMatchObject({
      conversionId: "image:resize",
      maxDimension: 1200,
    });
    expect(planFromRules("zip videos larger than 1 GB", { folder: f }).steps[0]).toMatchObject({
      type: "compress",
      when: { kinds: ["Video"], minBytes: 1e9 },
    });
    expect(planFromRules("rename photos with the date taken", { folder: f }).steps[0]).toMatchObject({
      type: "rename",
      rules: { template: "{taken} {name}" },
    });
    expect(planFromRules("clean up installers", { folder: f }).steps[0]).toMatchObject({
      type: "review",
      when: { kinds: ["Installers"] },
    });
    expect(kinds(planFromRules("write checksums", { folder: f }))).toEqual(["checksum"]);
    expect(planFromRules("what's taking space here", { folder: f }).extras).toEqual(["analyze"]);
    expect(() => planFromRules("make me a sandwich", { folder: f })).toThrow(/couldn't turn that into steps/);
  });
});

describe("plan validation", () => {
  const folder = join(HOME, "Downloads");

  it("keeps safe steps and drops the rest", () => {
    const check = validatePlan(
      {
        summary: "x",
        folder: "~/Downloads",
        steps: [
          { type: "move", destination: "Sorted" },
          { type: "trash" },
          { type: "run", command: "rm -rf /" },
          { type: "copy", destination: "/System/Library" },
          { type: "convert", conversionId: "image:bogus" },
          { type: "compress", when: { kinds: ["Video"] } },
        ],
        extras: ["find-duplicates", "format-disk"],
      },
      { folder },
    );
    expect(check.plan?.steps).toEqual([
      { type: "move", destination: join(folder, "Sorted") },
      { type: "compress", when: { kinds: ["Video"] } },
    ]);
    expect(check.plan?.extras).toEqual(["find-duplicates"]);
    expect(check.problems).toHaveLength(4);
    expect(check.problems.join(" ")).toMatch(/trash.*isn't allowed/);
  });

  it("refuses folders outside your home and connected drives", () => {
    expect(validatePlan({ folder: "/etc", steps: [{ type: "checksum" }] }, { folder }).plan).toBeUndefined();
    expect(safeFolder("/Volumes/Backup/x", [HOME, "/Volumes"])).toBe("/Volumes/Backup/x");
    expect(safeFolder("~/../../etc", [HOME])).toBeUndefined();
    expect(validatePlan({ steps: [] }, { folder }).plan).toBeUndefined();
    const wf = planToWorkflow(planFromRules("zip pdfs", { folder }), "Zip");
    expect(wf.steps).toHaveLength(1);
    // Saved plans must survive the workflow store's validation.
    expect(validateWorkflow(wf)).toEqual(wf);
    expect(PLAN_SYSTEM).toContain('"review"');
    expect(planPrompt("x", { folder, sample: ["a.pdf"] })).toContain("a.pdf");
  });
});

describe("AI providers", () => {
  it("talks to Ollama and OpenAI-compatible services, and explains failures", async () => {
    const seen: { url: string; body: Record<string, unknown>; auth?: string }[] = [];
    const fetchStub = (async (url: string, init: RequestInit) => {
      seen.push({
        url,
        body: JSON.parse(String(init.body)),
        auth: (init.headers as Record<string, string>).Authorization,
      });
      const ollama = url.includes("/api/chat");
      return new Response(
        JSON.stringify(
          ollama ? { message: { content: '{"ok":1}' } } : { choices: [{ message: { content: '{"ok":2}' } }] },
        ),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const o = completerFor(settings({ provider: "ollama" }), { fetch: fetchStub });
    expect(o?.remote).toBe(false);
    expect(await o?.complete("sys", "user")).toBe('{"ok":1}');
    expect(seen[0]).toMatchObject({
      url: "http://127.0.0.1:11434/api/chat",
      body: { model: "llama3.2", format: "json", stream: false },
    });
    const ai = completerFor(settings({ provider: "openai", apiKey: "k" }), { fetch: fetchStub });
    expect(ai?.remote).toBe(true);
    expect(await ai?.complete("sys", "user")).toBe('{"ok":2}');
    expect(seen[1]).toMatchObject({ url: "https://api.example.com/v1/chat/completions", auth: "Bearer k" });
    expect(completerFor(settings())).toBeUndefined();
    expect(() => completerFor(settings({ provider: "raycast" }), { raycastAvailable: false })).toThrow(/Raycast AI/);
    const ray = completerFor(settings({ provider: "raycast" }), {
      raycastAsk: async (p) => `got ${p.length}`,
      raycastAvailable: true,
    });
    expect(await ray?.complete("a", "b")).toBe("got 4");

    const down = completerFor(settings({ provider: "ollama" }), {
      fetch: (async () => {
        throw new Error("ECONNREFUSED");
      }) as unknown as typeof fetch,
    });
    await expect(down?.complete("s", "u")).rejects.toThrow(/Ollama isn't running/);
    const denied = completerFor(settings({ provider: "openai" }), {
      fetch: (async () => new Response("no", { status: 401 })) as unknown as typeof fetch,
    });
    await expect(denied?.complete("s", "u")).rejects.toMatchObject({ hint: expect.stringMatching(/API key/) });
    expect(isLocalUrl("http://localhost:1234/v1")).toBe(true);
    expect(isLocalUrl("not a url")).toBe(false);
  });

  it("reads JSON out of chatty answers", () => {
    expect(extractJson('Sure! ```json\n{"a": {"b": "}"}}\n```')).toEqual({ a: { b: "}" } });
    expect(extractJson('Here: {"x": 1} thanks')).toEqual({ x: 1 });
    expect(() => extractJson("no json")).toThrow(/didn't return/);
    expect(() => extractJson("{broken")).toThrow(/valid JSON/);
  });

  it("turns an AI answer into a validated plan", () => {
    const answer =
      '{"summary":"Sort","folder":"~/Downloads","steps":[{"type":"move","destination":"~/Documents/Invoices","when":{"nameContains":"invoice"}}]}';
    expect(validatePlan(extractJson(answer), { folder: HOME }).plan?.steps[0]).toMatchObject({
      destination: join(HOME, "Documents/Invoices"),
    });
  });
});

describe("smart rename, folders and summaries", () => {
  it("finds titles and dates", () => {
    expect(titleFromText("# Quarterly Report: Q3\n\nbody")).toBe("Quarterly Report- Q3");
    expect(titleFromText("\n\nMeeting notes with the design team. More text.")).toBe(
      "Meeting notes with the design team",
    );
    expect(titleFromText("{}")).toBeUndefined();
    expect(cleanTitle("a/b:c   d")).toBe("a-b-c d");
    expect(dateFromText("Due 2024-03-05")).toBe("2024-03-05");
    expect(dateFromText("Datum: 05.03.2024")).toBe("2024-03-05");
    expect(dateFromText("March 5, 2024")).toBe("2024-03-05");
    expect(dateFromText("none")).toBeUndefined();
  });

  it("suggests names from contents and PDF titles, or from an AI", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "untitled.md"), "# Trip to Lisbon\n\nPlans");
    await writeFile(join(dir, "scan001.txt"), "Invoice from ACME\nDate: 12.04.2024\nTotal 40 EUR");
    await writeFile(join(dir, "empty.txt"), "   ");
    const pdf = join(dir, "doc1.pdf");
    await runJxa(MAKE_TEST_PDF, { output: pdf, pages: 1, text: "" });
    await setPdfMetadata(pdf, { title: "Lease Agreement" }, join(dir, ".bak"));
    const rules = await suggestNames([join(dir, "untitled.md"), join(dir, "scan001.txt"), join(dir, "empty.txt"), pdf]);
    expect(rules.map((s) => s.name)).toEqual([
      "Trip to Lisbon.md",
      "2024-04-12 Invoice from ACME.txt",
      "Lease Agreement.pdf",
    ]);
    const ai = fake({ names: { "0": "Lisbon trip plan", "1": "bad/name:x" } }, true);
    const got = await suggestNames([join(dir, "untitled.md"), join(dir, "scan001.txt")], ai);
    expect(got.map((s) => s.name)).toEqual(["Lisbon trip plan.md", "bad-name-x.txt"]);
    expect(ai.calls[0]).not.toContain("Plans");
    const local = fake({ names: {} }, false);
    await suggestNames([join(dir, "untitled.md")], local);
    expect(local.calls[0]).toContain("Trip to Lisbon");
  });

  it("sorts files into folders", async () => {
    expect(classifyByRules("/d/Invoice-2024-03.pdf")).toMatchObject({ folder: "Finance/Invoices" });
    expect(classifyByRules("/d/Screenshot 2024.png").folder).toBe("Screenshots");
    expect(classifyByRules("/d/scan.pdf", "").folder).toBe("Scans");
    expect(classifyByRules("/d/x.pdf", "Bank statement for March").folder).toBe("Finance");
    expect(classifyByRules("/d/song.mp3").folder).toBe("Audio");
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "x");
    await writeFile(join(dir, "b.txt"), "y");
    const ai = await suggestFolders(
      [join(dir, "a.txt"), join(dir, "b.txt")],
      fake({ folders: { "0": "/Work/../Notes", "1": "" } }),
    );
    expect(ai.map((c) => c.folder)).toEqual(["Work/Notes", "Documents"]);
  });

  it("summarizes with or without AI", async () => {
    const text =
      "FileKit is a Raycast extension for files. It creates files, converts formats and organizes folders. The weather was nice. FileKit keeps every file operation undoable, so files are safe.";
    const r = extractiveSummary(text, 2);
    expect(r.keywords).toContain("filekit");
    expect(r.summary).toHaveLength(2);
    const dir = await tempDir();
    const doc = join(dir, "notes.txt");
    await writeFile(doc, `${text}\nInvoice date 2024-01-31, total €120.50`);
    const offline = await summarize(doc);
    expect(offline).toMatchObject({ from: "built-in rules", facts: { Date: "2024-01-31", Amount: "€120.50" } });
    const remoteNoContents = await summarize(doc, fake({}, true));
    expect(remoteNoContents.from).toMatch(/sending contents to online AI is off/);
    const viaAi = await summarize(
      doc,
      fake({ title: "Notes", summary: ["One", 2], keyFacts: { Total: 120 }, keywords: ["k"] }, true),
      { sendContents: true },
    );
    expect(viaAi).toEqual({
      title: "Notes",
      points: ["One"],
      facts: { Total: "120" },
      keywords: ["k"],
      from: "Fake AI",
    });
    await writeFile(join(dir, "blank.txt"), "");
    expect((await summarize(join(dir, "blank.txt"))).points).toEqual([]);
  });
});
