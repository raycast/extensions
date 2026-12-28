import { readFileSync, writeSync } from "node:fs";
import { Script } from "node:vm";
import { inspect } from "node:util";
import { createRequire, stripTypeScriptTypes } from "node:module";

// Choose expression or statement syntax at compile time. Never retry a throwing expression.
function compile(code, expression) {
  if (expression) {
    try {
      return new Script(`(${code}\n)`, { filename: "expression" });
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  return new Script(code, { filename: "snippet" });
}

function format(value) {
  if (typeof value === "string") return value;
  if (value === null || typeof value !== "object") return String(value);
  try {
    return (
      JSON.stringify(
        value,
        (_, v) => (typeof v === "bigint" ? `${v}n` : typeof v === "number" && !Number.isFinite(v) ? String(v) : v),
        2,
      ) ?? String(value)
    );
  } catch {
    return inspect(value, { depth: 6, customInspect: false });
  }
}

async function run() {
  const [, , language, mode] = process.argv;
  const source = readFileSync(0, "utf8");
  const expression = mode === "expression";
  const code = language === "typescript" ? stripTypeScriptTypes(source) : source;
  globalThis.require = createRequire(import.meta.url);
  let value;
  if (expression && language === "javascript") {
    try {
      value = JSON.parse(source);
    } catch {
      value = await compile(code, true).runInThisContext();
    }
  } else {
    value = await compile(code, expression).runInThisContext();
  }
  if (expression) {
    writeSync(3, Object.prototype.toString.call(value).slice(8, -1).toLowerCase());
    process.stdout.write(format(value));
  }
}

run().catch((error) => {
  console.error(String(error));
  process.exitCode = 1;
});
