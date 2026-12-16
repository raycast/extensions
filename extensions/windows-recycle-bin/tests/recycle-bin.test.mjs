import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { emptyScript, formatSize } from "../src/recycle-bin.ts";

test("sizes distinguish missing values, empty files and large folders", () => {
  assert.equal(formatSize(null), "—");
  assert.equal(formatSize(0), "0 B");
  assert.equal(formatSize(1536), "1.5 KB");
  assert.equal(formatSize(5 * 1024 ** 3), "5 GB");
});

// Run only the control flow against in-memory objects. Never load the Shell or the real cmdlet.
function simulate(initialCount, outcome) {
  const script = emptyScript.replace("Clear-RecycleBin -Force -ErrorAction Stop", "Invoke-FakeClear");
  assert.match(script, /Invoke-FakeClear/);
  assert.doesNotMatch(script, /Clear-RecycleBin|Shell\.Application/i);
  const mock = `
    $ErrorActionPreference = 'Stop'
    $state = @{ Count = ${initialCount}; Calls = 0 }
    $bin = [pscustomobject]@{}
    $bin | Add-Member ScriptMethod Items { $state }
    $shell = [pscustomobject]@{}
    $shell | Add-Member ScriptMethod NameSpace { $bin }
    function Invoke-FakeClear {
      $state.Calls++
      ${outcome}
    }
    try { $status = & { ${script} } } catch { $status = 'failed' }
    $status + '/' + $state.Calls
  `;
  return execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", mock], {
    windowsHide: true,
    encoding: "utf8",
  }).trim();
}

test("empty bin skips clearing", () => assert.equal(simulate(0, ""), "already-empty/0"));
test("clears once and verifies the result", () => assert.equal(simulate(3, "$state.Count = 0"), "cleared/1"));
test("partial deletion is a failure", () => assert.equal(simulate(3, "$state.Count = 1"), "failed/1"));
test("failed drive does not report success", () => assert.equal(simulate(3, "throw 'denied'"), "failed/1"));
test("drive error with verified empty bin", () => {
  assert.equal(simulate(1, "$state.Count = 0; throw 'empty drive'"), "cleared/1");
});
