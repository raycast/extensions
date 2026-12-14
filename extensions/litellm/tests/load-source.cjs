const { readFileSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

// Run the extension's TypeScript in Node, replacing only Raycast's host-provided API.
module.exports = function loadSource(path, mocks = {}) {
  const modules = new Map();
  function load(filename) {
    if (modules.has(filename)) return modules.get(filename).exports;
    const compiled = new Module(filename, module);
    modules.set(filename, compiled);
    compiled.paths = Module._nodeModulePaths(dirname(filename));
    const originalRequire = compiled.require.bind(compiled);
    compiled.require = (id) => {
      if (Object.hasOwn(mocks, id)) return mocks[id];
      if (id.startsWith(".")) return load(resolve(dirname(filename), `${id}.ts`));
      return originalRequire(id);
    };
    const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
    });
    compiled._compile(outputText, filename);
    return compiled.exports;
  }
  return load(resolve(__dirname, "..", path));
};
