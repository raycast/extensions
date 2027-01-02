const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

// Exercise the TypeScript modules with Raycast APIs mocked, without a Raycast runtime.
function loadTypescript(relativePath, mocks = {}, processOverride) {
  const filename = path.resolve(__dirname, "..", relativePath);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true },
  }).outputText;
  const loaded = new Module(filename);
  loaded.filename = filename;
  const requireFromFile = Module.createRequire(filename);
  loaded.require = (specifier) => {
    if (specifier === "__test_process__") return processOverride;
    if (Object.hasOwn(mocks, specifier)) return mocks[specifier];
    return requireFromFile(specifier);
  };
  loaded._compile((processOverride ? 'const process = require("__test_process__");\n' : "") + output, filename);
  return loaded.exports;
}

module.exports = { loadTypescript };
