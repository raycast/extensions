import { describe, expect, it } from "vitest";

import { PORTABLE_UNINSTALL_FAILED } from "./errors";
import { buildElevatedUpgradeBatchScript, parseBatchEventLines, withQuerySlot } from "./spawn";

/** Flush enough microtasks for a woken queue waiter to re-enter the loop. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

describe("withQuerySlot", () => {
  it("runs up to three queries concurrently and queues the rest", async () => {
    let active = 0;
    let peak = 0;
    const gates: Array<() => void> = [];

    const task = () =>
      withQuerySlot(async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise<void>((resolve) => gates.push(resolve));
        active--;
      });

    const runs = [task(), task(), task(), task(), task()];
    await settle();

    // Only three slots — the other two tasks must be waiting.
    expect(gates.length).toBe(3);
    expect(active).toBe(3);

    gates.shift()!();
    await settle();
    expect(gates.length).toBe(3);
    expect(active).toBe(3);

    while (gates.length > 0) {
      gates.shift()!();
      await settle();
    }
    await Promise.all(runs);

    expect(peak).toBe(3);
    expect(active).toBe(0);
  });

  it("releases the slot when the query throws", async () => {
    await expect(
      withQuerySlot(async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    // All slots must be free again: three new tasks enter immediately.
    let entered = 0;
    const gates: Array<() => void> = [];
    const runs = [0, 1, 2].map(() =>
      withQuerySlot(async () => {
        entered++;
        await new Promise<void>((resolve) => gates.push(resolve));
      }),
    );
    await settle();
    expect(entered).toBe(3);
    for (const gate of gates) gate();
    await Promise.all(runs);
  });
});

describe("parseBatchEventLines", () => {
  it("parses complete JSONL lines and retains incomplete trailing fragments", () => {
    const first = '{"type":"batch_started"}\r\n{"type":"starting","index":0}\r\n{"type":"pid"';
    const r1 = parseBatchEventLines(first, 0);
    expect(r1.events).toEqual([{ type: "batch_started" }, { type: "starting", index: 0 }]);
    expect(r1.nextCount).toBe(2);

    const second = first + ',"index":0,"pid":4321}\r\n\r\nnot-json\r\n{"type":"done","index":0,"exitCode":0}\r\n';
    const r2 = parseBatchEventLines(second, r1.nextCount);
    expect(r2.events).toEqual([
      { type: "pid", index: 0, pid: 4321 },
      { type: "done", index: 0, exitCode: 0 },
    ]);
    expect(r2.nextCount).toBe(6);
  });

  it("handles empty or unchanged inputs without emitting duplicate events", () => {
    expect(parseBatchEventLines("", 0)).toEqual({ events: [], nextCount: 0 });
    expect(parseBatchEventLines('{"type":"batch_started"}\n', 1)).toEqual({ events: [], nextCount: 1 });
  });
});

describe("buildElevatedUpgradeBatchScript", () => {
  it("verifies manifest SHA-256, checks owner liveness, matches PORTABLE_UNINSTALL_FAILED, and fits EncodedCommand", () => {
    const manifestPath = "C:\\Users\\Alice Smith\\AppData\\Local\\Temp\\winget's-dir\\manifest.json";
    const expectedSha = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const script = buildElevatedUpgradeBatchScript({
      manifestPath,
      expectedManifestSha256: expectedSha,
      ownerPid: 4321,
    });

    expect(script).toContain(
      `$ManifestPath = 'C:\\Users\\Alice Smith\\AppData\\Local\\Temp\\winget''s-dir\\manifest.json'`,
    );
    expect(script).toContain(`$ExpectedManifestSha256 = '${expectedSha}'`);
    expect(script).toContain("$OwnerPid = 4321");
    expect(script).toContain("SHA256]::Create()");
    expect(script).toContain("throw 'Batch manifest integrity check failed.'");
    expect(script.indexOf("Batch manifest integrity check failed")).toBeLessThan(script.indexOf("ConvertFrom-Json"));
    expect(script).toContain("Get-Process -Id $OwnerPid -ErrorAction SilentlyContinue");
    expect(script).toContain("function Format-WinArg");
    expect(script).toContain(`if ($Arg -notmatch '[\\s"]')`);
    expect(script).toContain("CreateNoWindow = $true");
    expect(script).toContain("Write-BatchEvent @{ type = 'batch_started' }");
    expect(script).toContain("Write-BatchEvent @{ type = 'pid'; index = $Index; pid = $proc.Id }");
    expect(script).toContain("Test-Path -LiteralPath $manifest.stopFile");
    expect(script).toContain("Installer failed with exit code:?\\s*1618\\b");
    expect(script).toContain(`$res.exitCode -eq ${PORTABLE_UNINSTALL_FAILED | 0}`);
    expect(script).not.toContain("-1978335147");
    expect(script).toContain("--force");
    expect(script).toContain("Write-BatchEvent @{ type = 'done'");

    const encoded = Buffer.from(script, "utf16le").toString("base64");
    expect(encoded.length).toBeLessThan(20_000);
  });
});
