import fc from "fast-check";
import { mkdir, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nameKey } from "../../src/lib/filesystem/names";
import { DEFAULT_RULES, planRenames, type RenameRules } from "../../src/lib/rename/plan";
import { relocateAll } from "../../src/lib/rename/relocate";
import { compareFolders, VERSIONS_DIR } from "../../src/lib/sync/compare";
import { executeSync } from "../../src/lib/sync/execute";
import { planOneWay } from "../../src/lib/sync/plan";
import { handlers, tempDir } from "../helpers";

/**
 * Randomized checks of the promises FileKit makes: renames never collide, moves never lose a file,
 * and a sync leaves the destination matching the source without deleting anything for good.
 */
const nameArb = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 _-]{0,10}$/).map((s) => s.trim() || "f");

describe("rename planner", () => {
  it("never plans two items onto the same name, or onto an existing file", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(nameArb, { minLength: 1, maxLength: 12, selector: (s) => nameKey(s) }),
        fc.uniqueArray(nameArb, { maxLength: 6, selector: (s) => nameKey(s) }),
        fc.record({
          find: fc.constantFrom("", "a", "1", " "),
          replace: fc.constantFrom("", "b", "x", "-"),
          template: fc.constantFrom("{name}", "{n}", "{name} {n}", "file"),
          caseMode: fc.constantFrom("keep", "lower", "upper", "kebab") as fc.Arbitrary<RenameRules["caseMode"]>,
        }),
        (names, others, r) => {
          const rules: RenameRules = { ...DEFAULT_RULES, ...r, pad: 2 };
          const files = names.map((n) => `${n}.txt`);
          const extra = others.map((o) => `${o}.txt`).filter((o) => !files.some((f) => nameKey(f) === nameKey(o)));
          const plan = planRenames(
            files.map((f) => ({ path: `/d/${f}`, isDirectory: false })),
            rules,
            { listing: new Map([["/d", [...files, ...extra]]]) },
          );
          const ok = plan.filter((p) => p.status === "ok");
          const targets = ok.map((p) => nameKey(p.newName));
          expect(new Set(targets).size).toBe(targets.length);
          for (const p of ok) {
            const takenByOther = extra.some((e) => nameKey(e) === nameKey(p.newName));
            expect(takenByOther).toBe(false);
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("moving files", () => {
  it("never loses or overwrites a file, whatever the permutation", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc
          .integer({ min: 2, max: 7 })
          .chain((n) =>
            fc.tuple(fc.constant(n), fc.shuffledSubarray([...Array(n).keys()], { minLength: n, maxLength: n })),
          ),
        async ([n, perm]) => {
          const dir = await tempDir();
          for (let i = 0; i < n; i += 1) await writeFile(join(dir, `f${i}`), `content ${i}`);
          // Rotate names: f_i → f_perm[i], including swaps and cycles.
          const result = await relocateAll(
            perm.map((to, from) => ({ from: join(dir, `f${from}`), to: join(dir, `f${to}`) })),
          );
          expect(result.failed).toEqual([]);
          const contents = new Set<string>();
          for (const name of await readdir(dir)) contents.add(await readFile(join(dir, name), "utf8"));
          expect(contents.size).toBe(n);
          for (let i = 0; i < n; i += 1) expect(await readFile(join(dir, `f${perm[i]}`), "utf8")).toBe(`content ${i}`);
          await rm(dir, { recursive: true, force: true });
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe("sync", () => {
  const T = new Date("2024-01-01T00:00:00Z").getTime();
  const fileArb = fc.record({
    name: fc.constantFrom("a.txt", "b.txt", "c.txt", "sub/d.txt", "sub/e.txt"),
    body: fc.constantFrom("1", "22", "333"),
    age: fc.integer({ min: 0, max: 3 }),
  });

  it("mirrors the source exactly and keeps every replaced or removed file aside", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fileArb, { maxLength: 5 }), fc.array(fileArb, { maxLength: 5 }), async (src, dst) => {
        const root = await tempDir();
        const a = join(root, "a");
        const b = join(root, "b");
        await mkdir(a);
        await mkdir(b);
        const write = async (base: string, f: { name: string; body: string; age: number }) => {
          await mkdir(join(base, f.name, ".."), { recursive: true });
          await writeFile(join(base, f.name), f.body);
          const t = new Date(T + f.age * 3_600_000);
          await utimes(join(base, f.name), t, t);
        };
        for (const f of src) await write(a, f);
        for (const f of dst) await write(b, f);
        const before = new Map<string, string>();
        for (const f of dst) before.set(f.name, await readFile(join(b, f.name), "utf8"));
        const plan = planOneWay((await compareFolders(a, b)).entries, { mode: "mirror", conflicts: "source" });
        const r = await executeSync(plan, { a, b }, { handlers: handlers().handlers });
        expect(r.failed).toEqual([]);
        const again = planOneWay((await compareFolders(a, b)).entries, { mode: "mirror", conflicts: "source" });
        expect(again.filter((x) => x.kind !== "skip")).toEqual([]);
        // Every old destination file still exists: in place (identical) or in .FileKit Versions.
        const kept: string[] = [];
        const versions = join(b, VERSIONS_DIR);
        const walkAll = async (d: string): Promise<void> => {
          for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
            if (e.isDirectory()) await walkAll(join(d, e.name));
            else kept.push(await readFile(join(d, e.name), "utf8"));
          }
        };
        await walkAll(versions);
        for (const [name, body] of before) {
          const now = await readFile(join(b, name), "utf8").catch(() => undefined);
          expect(now === body || kept.includes(body)).toBe(true);
        }
        await rm(root, { recursive: true, force: true });
      }),
      { numRuns: 30 },
    );
  });
});
