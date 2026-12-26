const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/printer-status.ts"), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const names = new Proxy({}, { get: (_, name) => name });
const statusModule = {};
new Function("exports", "require", outputText)(statusModule, () => ({ Color: names, Icon: names }));
const getLabel = (printerGeneralStatus, alerts) =>
  statusModule.getPrinterStatus({ printerGeneralStatus, alerts }).label;

for (const alert of ["Out of paper", "Out of toner", "Door open", "Paper jam", "Offline"]) {
  test(`${alert} overrides every general status`, () => {
    for (const status of ["idle", "printing", "warmup", "other", null]) {
      assert.equal(getLabel(status, ["Low on toner", alert]), "Needs Attention");
    }
  });
}

test("low supplies don't hide the general status", () => {
  assert.equal(getLabel("idle", ["Low on toner", "Low on paper"]), "Ready");
  assert.equal(getLabel("printing", ["Low on toner"]), "Printing");
  assert.equal(getLabel("other", ["Low on toner"]), "Standby or Unavailable");
});

test("a service request only blocks a printer that isn't idle or printing", () => {
  assert.equal(getLabel("idle", ["Service requested"]), "Ready");
  assert.equal(getLabel("other", ["Service requested"]), "Needs Attention");
});
