import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { panelContent } from "../src/lib/breakdown.ts";
import { presentPanel } from "../src/lib/panel.ts";

test("panel formats archive-only counts, missing senders and age-only clears", () => {
  const names = new Map();
  const result = panelContent(
    {
      outcome: "cleared",
      title: "Cleared",
      apps: [{ identifier: "", notifications: 0 }],
    },
    names,
  );
  assert.deepEqual(result.rows, [
    { identifier: "", name: "Unknown Source", count: 0 },
  ]);
  assert.equal(result.title, "Notifications cleared");
  assert.equal(
    panelContent(
      { outcome: "empty", title: "No eligible old notifications", apps: [] },
      names,
    ).subtitle,
    "No eligible old notifications",
  );
  const long = panelContent(
    {
      outcome: "cleared",
      title: "Cleared",
      apps: [{ identifier: "x".repeat(257), notifications: 2500 }],
    },
    names,
  );
  assert.equal(long.title, "2,500 notifications cleared");
  assert.equal(long.rows[0].identifier, "");
  assert.equal(long.rows[0].name.length, 120);
});

test("the panel bridge sends display data only through stdin and requires readiness", async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "summary-panel-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "panel");
  const content = { title: "Fixture", rows: [] };
  assert.equal(await presentPanel(file, content), false);
  writeFileSync(
    file,
    `#!/usr/bin/env node
    const content=JSON.parse(require("fs").readFileSync(0,"utf8"));
    if(process.argv.length!==2)process.exit(1);
    if(content.title==="Fixture")console.log("ready");
    else if(content.title==="fail")process.exit(1);
    else console.log("no");
  `,
    { mode: 0o700 },
  );
  assert.equal(await presentPanel(file, content), true);
  assert.equal(await presentPanel(file, { ...content, title: "fail" }), false);
  assert.equal(await presentPanel(file, { ...content, title: "other" }), false);
});

test("the live bridge accepts split acknowledgements, sends the final frame and cancels on failure", async (t) => {
  const { startPanel } = await import("../src/lib/panel.ts");
  const dir = mkdtempSync(path.join(tmpdir(), "summary-live-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "panel");
  writeFileSync(
    file,
    `#!/usr/bin/env node
    const lines=require("readline").createInterface({input:process.stdin});
    if(process.argv[2]!=="--live")process.exit(1);
    let first=true;
    lines.on("line",line=>{
      const data=JSON.parse(line);
      if(first){
        first=false;
        if(data.kind!=="pending")process.exit(2);
        process.stdout.write("pending\\n");
      }else{
        if(data.title!=="Done")process.exit(3);
        process.stdout.write("rea");
        setTimeout(()=>console.log("dy"),20);
      }
    });
  `,
    { mode: 0o700 },
  );
  const pending = { kind: "pending", title: "Updating", rows: [] };
  const finish = startPanel(file, pending);
  await new Promise((resolve) => setTimeout(resolve, 130));
  assert.equal(await finish({ title: "Done", rows: [] }), true);
  assert.equal(await startPanel(file, pending)(), false);
  assert.equal(
    await startPanel(file, pending)({ title: "bad", rows: [] }),
    false,
  );
});
