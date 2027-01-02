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
const getStatus = (printerGeneralStatus, alerts) => statusModule.getPrinterStatus({ printerGeneralStatus, alerts });
const getLabel = (printerGeneralStatus, alerts) => getStatus(printerGeneralStatus, alerts).label;

for (const alert of ["Out of paper", "Out of toner", "Door open", "Paper jam", "Offline", "Supply missing", "Output tray full"]) {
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

for (const alert of ["Service requested", "Input tray missing", "Output tray missing", "Input tray empty"]) {
  test(`${alert} only blocks a printer that isn't idle or printing`, () => {
    assert.equal(getLabel("idle", [alert]), "Ready");
    assert.equal(getLabel("other", [alert]), "Needs Attention");
  });
}

test("a custom status is shown as reported", () => {
  assert.equal(getLabel("Calibrating  colors\n", []), "Calibrating colors");
  assert.equal(getStatus("Calibrating colors", []).tintColor, "SecondaryText");
  assert.equal(getStatus("Fuser error 010-397", []).label, "Fuser error 010-397");
  assert.equal(getStatus("Fuser error 010-397", []).tintColor, "Red");
  assert.equal(getLabel("Tray 2 stuck", ["Paper jam"]), "Needs Attention: Tray 2 stuck");
});

test("a custom status named like an Object.prototype key is shown as reported", () => {
  for (const status of ["constructor", "toString", "__proto__"]) assert.equal(getLabel(status, []), status);
});

test("an unknown or missing status stays unknown", () => {
  for (const status of ["unknown", null, " "]) assert.equal(getLabel(status, []), "Status Unknown");
});
