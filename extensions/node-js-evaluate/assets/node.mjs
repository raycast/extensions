import { readFileSync, createWriteStream } from "node:fs";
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

// Keep JSON copyable for plain data. Do not silently turn Maps into {} or omit undefined fields.
function jsonValue(_, value) {
  if (typeof value === "bigint") return `${value}n`;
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
    // Keep the result separate from console output, including when the value is undefined.
    const type = Object.prototype.toString
      .call(value)
      .slice(8, -1)
      .toLowerCase()
      .replace(/[\r\n]/g, " ");
    createWriteStream(null, { fd: 3 }).end(`${type}\n${format(value)}`);
  }
}

run().catch((error) => {
  console.error(String(error));
  process.exitCode = 1;
});
