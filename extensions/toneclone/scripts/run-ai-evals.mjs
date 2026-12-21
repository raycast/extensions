import { spawnSync } from "node:child_process";
import { delimiter, join } from "node:path";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

// Raycast CLI 2.15.x can exit zero after failed evals or a caught remote error.
// Treat its explicit summary as a contract; missing/changed output fails closed.
export function evalsPassed(output, expectedCount) {
  if (!Number.isSafeInteger(expectedCount) || expectedCount <= 0) return false;
  const text = stripVTControlCharacters(output);
  const summaries = text.match(/^Total Score:[^\r\n]*$/gm) || [];
  if (summaries.length !== 1) return false;
  const summary = summaries[0].match(/^Total Score:\s*([\d.]+)%\s*│\s*(\d+)\/(\d+) Passed([^\r\n]*)$/);
  if (!summary) return false;
  const [, score, passed, total, rest] = summary;
  return (
    Number(score) === 100 &&
    Number(total) === expectedCount &&
    Number(passed) === Number(total) &&
    !/\b[1-9]\d* (?:Failed|Skipped)\b/.test(rest)
  );
}

export function run() {
  // This is the full-suite release gate. Use ray evals directly for selected diagnostics.
  if (process.argv.length > 2) {
    console.error("The AI evaluation gate accepts no overrides; use npx ray evals for selected diagnostics.");
    return 1;
  }
  const root = fileURLToPath(new URL("../", import.meta.url));
  const cli = fileURLToPath(new URL("../node_modules/@raycast/api/bin/run.js", import.meta.url));
  const output = mkdtempSync(join(tmpdir(), "toneclone-ai-evals-"));
  const invoke = (args) => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: join(root, "node_modules/.bin") + delimiter + (process.env.PATH || ""),
      },
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["inherit", "pipe", "pipe"],
    });
    process.stdout.write(result.stdout || "");
    process.stderr.write(result.stderr || "");
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Raycast CLI failed (status ${result.status})`);
    return result.stdout || "";
  };
  try {
    invoke(["build", "--output", output]);
    const manifest = join(output, "package.json");
    const evals = JSON.parse(readFileSync(manifest, "utf8")).ai?.evals;
    if (!Array.isArray(evals) || !evals.length) throw new Error("Built manifest contains no AI evaluations");
    // Pass the exact built manifest file: the CLI ignores skipBuild for a directory path.
    const text = invoke(["evals", "--non-interactive", "--skipBuild", "--extension", manifest]);
    if (!evalsPassed(text, evals.length)) {
      throw new Error(`Require all ${evals.length} configured evals to pass, with no missing or skipped results`);
    }
    return 0;
  } catch (error) {
    console.error(`AI evaluation gate failed: ${error.message}`);
    return 1;
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]))
  process.exitCode = run();
