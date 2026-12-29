// These fixed programs are bundled with the extension. User code is sent on stdin, never in argv.
export const nodeWorker = String.raw`import { readFileSync, createWriteStream } from "node:fs";
import { Script, constants } from "node:vm";
import { inspect } from "node:util";
import { createRequire, stripTypeScriptTypes } from "node:module";

// Choose expression or statement syntax at compile time. Never retry a throwing expression.
function compile(source, language, expression) {
  function script(text, filename) {
    const code = language === "typescript" ? stripTypeScriptTypes(text) : text;
    return new Script(code, { filename, importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
  }
  if (expression) {
    try {
      // Parse as an expression before stripping types so bare objects aren't treated as blocks.
      return script("(" + source + "\n)", "expression");
    } catch (error) {
      if (!(error instanceof SyntaxError) && error.code !== "ERR_INVALID_TYPESCRIPT_SYNTAX") throw error;
    }
  }
  return script(source, "snippet");
}

// Keep JSON copyable for plain data. Do not silently turn Maps into {} or omit undefined fields.
function jsonValue(_, value) {
  if (typeof value === "bigint") return String(value) + "n";
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  if (value === null || ["string", "number", "boolean"].includes(typeof value)) return value;
  if (typeof value !== "object") throw new TypeError("Not a JSON value");
  const proto = Object.getPrototypeOf(value);
  if (proto !== null && proto !== Object.prototype && !Array.isArray(value)) throw new TypeError("Non-plain object");
  if (Object.getOwnPropertySymbols(value).length) throw new TypeError("Symbol keys");
  return value;
}

function format(value) {
  if (value === null || typeof value !== "object") return String(value);
  try {
    return JSON.stringify(value, jsonValue, 2);
  } catch {
    return inspect(value, { depth: 6, customInspect: false, colors: false });
  }
}

async function run() {
  const [, language, mode] = process.argv;
  const source = readFileSync(0, "utf8");
  const expression = mode === "expression";
  globalThis.require = createRequire(import.meta.url);
  let value;
  if (expression && language === "javascript") {
    try {
      value = JSON.parse(source);
    } catch {
      value = await compile(source, language, true).runInThisContext();
    }
  } else {
    value = await compile(source, language, expression).runInThisContext();
  }
  if (expression) {
    // Keep the result separate from console output, including when the value is undefined.
    const type = Object.prototype.toString
      .call(value)
      .slice(8, -1)
      .toLowerCase()
      .replace(/[\r\n]/g, " ");
    createWriteStream(null, { fd: 3 }).end(type + "\n" + format(value));
  }
}

run().catch((error) => {
  console.error(String(error));
  process.exitCode = 1;
});`;

export const pythonWorker = String.raw`import sys

source = sys.stdin.read()
namespace = {"__name__": "__main__"}
if sys.argv[1] == "expression":
    value = eval(compile(source.strip(), "<expression>", "eval"), namespace)
    with open(3, "w", encoding="utf-8") as result:
        result.write(f"{type(value).__name__}\n{value}")
else:
    exec(compile(source, "<snippet>", "exec"), namespace)`;
