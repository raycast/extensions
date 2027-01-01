import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// The sources are written for Raycast's bundler: extensionless imports, types imported
// without `type`, and a runtime that exists only inside Raycast.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@raycast/api") {
      return { url: new URL("./raycast-api.ts", import.meta.url).href, shortCircuit: true };
    }
    if (specifier === "node:fs/promises" && context.parentURL?.includes("/src/lib/")) {
      return { url: new URL("./installed.ts", import.meta.url).href, shortCircuit: true };
    }
    const extensionless = specifier.startsWith(".") && !/\.\w+(\?.*)?$/.test(specifier);
    return nextResolve(extensionless ? `${specifier}.ts` : specifier, context);
  },
  load(url, context, nextLoad) {
    const path = url.startsWith("file:") ? fileURLToPath(url) : "";
    if (!path.endsWith(".ts") || path.includes("/node_modules/")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
      fileName: path,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, inlineSourceMap: true },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
