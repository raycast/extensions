// Loads a Raycast view (`src/*.tsx`) in the test process that registers this hook (`module.register`), so one call of
// the view's own function returns the element tree it draws (round 12, 12-03: History's failure was in its JSX
// conditions, which `free-disk-view.mts` cannot reach). The view is compiled by the extension's own TypeScript; React,
// @raycast/api and @raycast/utils resolve to `raycast-view-stub.mjs`, and so do the view's child components (the other
// `.tsx` files and `use-mint-cli`, which import more of Raycast), as named markers. Every other module loads as it is.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const STUB = new URL("./raycast-view-stub.mjs", import.meta.url).href;
const FRAMEWORK = new Set(["@raycast/api", "@raycast/utils", "react", "react/jsx-runtime"]);
const CHILDREN = new Set([
  "./asking-mint",
  "./care-actions",
  "./confirm-in-mint",
  "./missing-mint",
  "./plan-wall",
  "./use-mint-cli",
]);

export async function resolve(specifier, context, next) {
  if (FRAMEWORK.has(specifier)) return { url: STUB, shortCircuit: true };
  if (CHILDREN.has(specifier) && context.parentURL?.endsWith(".tsx")) return { url: STUB, shortCircuit: true };
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (!url.endsWith(".tsx")) return next(url, context);
  const fileName = fileURLToPath(url);
  const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
    fileName,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  return { format: "module", source: outputText, shortCircuit: true };
}
