/* eslint-disable @typescript-eslint/no-require-imports */
const os = require("os");
const path = require("path");
const { performance } = require("perf_hooks");

const ROOT = path.resolve(__dirname, "..");
require(path.join(ROOT, "tests", "ts-hook.cjs"));

const { ALL_COMMANDS } = require(path.join(ROOT, "src", "lib", "commands.ts"));
const { getStaticCommandSample } = require(path.join(ROOT, "src", "lib", "commandSamples.ts"));
const { runPipeline } = require(path.join(ROOT, "src", "lib", "pipelines.ts"));
const { buildCommandPreview } = require(path.join(ROOT, "src", "lib", "preview.ts"));
const { getInputSuggestionsWithReasons } = require(path.join(ROOT, "src", "lib", "suggestions.ts"));
const { getInputStats } = require(path.join(ROOT, "src", "lib", "text.ts"));
const { DEFAULT_SETTINGS } = require(path.join(ROOT, "src", "lib", "types.ts"));

const commandsById = new Map(ALL_COMMANDS.map((cmd) => [cmd.id, cmd]));
const ITERATIONS = 20;

const shortText = "The quick brown fox jumps over the lazy dog. foo bar baz (v2 build 9).";
const persianEmojiText = Array.from(
  { length: 80 },
  (_, i) => `👩‍💻 ${i + 1} — سلام دنیا، می‌كنم foo bar ${"😀🎉".repeat(4)}`,
).join("\n");
const long10kLines = Array.from(
  { length: 10_000 },
  (_, i) => `  Row ${i + 1}: foo item ${i} — value ${i * 2}  `,
).join("\n");
const structuredJson = JSON.stringify({
  generatedAt: "2026-12-29T00:00:00Z",
  items: Array.from({ length: 140 }, (_, i) => ({
    id: i + 1,
    name: `item-${i + 1}`,
    active: i % 2 === 0,
    note: "foo bar baz",
  })),
});
const structuredCsv = [
  "id,name,department,score",
  ...Array.from({ length: 500 }, (_, i) => `${i + 1},user-${i + 1},dept-${i % 8},${(i * 17) % 100}`),
].join("\n");

const scenarios = [
  { name: "short", input: shortText },
  { name: "persian-emoji", input: persianEmojiText },
  { name: "long-10k", input: long10kLines },
  { name: "structured-json", input: structuredJson },
  { name: "structured-csv", input: structuredCsv },
];

const pipelineSteps = [
  { commandId: "textPowerTools.trimLines", params: { direction: "both" } },
  { commandId: "textPowerTools.findReplace", params: { find: "foo", replace: "bar", mode: "literal" } },
  { commandId: "textPowerTools.cleanWhitespace", params: { mode: "collapseSpaces" } },
];

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function maybeGc() {
  if (typeof global.gc === "function") {
    global.gc();
  }
}

function bench(label, fn) {
  maybeGc();
  fn(); // warm-up
  const times = [];
  const deltasKb = [];
  for (let i = 0; i < ITERATIONS; i += 1) {
    maybeGc();
    const heapBefore = process.memoryUsage().heapUsed;
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
    deltasKb.push((process.memoryUsage().heapUsed - heapBefore) / 1024);
  }
  const sortedTimes = [...times].sort((a, b) => a - b);
  const sortedDeltas = [...deltasKb].sort((a, b) => a - b);
  return {
    label,
    medianMs: percentile(sortedTimes, 50),
    p95Ms: percentile(sortedTimes, 95),
    heapDeltaKb: percentile(sortedDeltas, 50),
  };
}

function main() {
  const sortLinesCmd = commandsById.get("textPowerTools.sortLines");
  const pinned = new Set();
  const rows = [];

  for (const s of scenarios) {
    rows.push(
      bench(`pipeline/${s.name}`, () =>
        runPipeline(pipelineSteps, commandsById, s.input, "", DEFAULT_SETTINGS, false),
      ),
    );
    rows.push(bench(`stats-cached/${s.name}`, () => getInputStats(s.input)));
    rows.push(
      bench(`preview/${s.name}`, () =>
        buildCommandPreview({
          command: sortLinesCmd,
          input: s.input,
          clipboard: "",
          inputSourceLabel: "Selection",
          settings: DEFAULT_SETTINGS,
        }),
      ),
    );
    rows.push(bench(`suggest/${s.name}`, () => getInputSuggestionsWithReasons(s.input, pinned)));
  }

  rows.push(
    bench("search/all-commands+samples", () => {
      const q = "json";
      let hits = 0;
      for (const cmd of ALL_COMMANDS) {
        const sample = getStaticCommandSample(cmd.id) ?? "";
        if (cmd.title.toLowerCase().includes(q) || sample.toLowerCase().includes(q)) {
          hits += 1;
        }
      }
      return hits;
    }),
  );

  const lines = [
    "# Text Power Tools — Benchmark Summary",
    "",
    `- Node.js: ${process.version}`,
    `- OS: ${os.platform()} ${os.release()} (${os.arch()})`,
    `- CPU: ${(os.cpus()[0] && os.cpus()[0].model) || "unknown"} (${os.cpus().length} cores)`,
    `- Iterations: ${ITERATIONS} (after warm-up)`,
    "",
    "| Benchmark | Median ms | p95 ms | Heap Δ KB |",
    "| --- | ---: | ---: | ---: |",
    ...rows.map(
      (r) =>
        `| ${r.label} | ${r.medianMs.toFixed(3)} | ${r.p95Ms.toFixed(3)} | ${r.heapDeltaKb.toFixed(1)} |`,
    ),
    "",
  ];
  console.log(lines.join("\n"));
}

main();
