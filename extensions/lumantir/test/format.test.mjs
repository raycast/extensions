// Tests for the pure helpers in src/format.ts: markdown rendering and question routing.
import test from "node:test";
import assert from "node:assert/strict";
import lumantir from "../out/lumantir.js";
import format from "../out/format.js";
import { KEY, startFake } from "./fake-server.mjs";

const { Lumantir } = lumantir;
const { worldToMarkdown, reportToMarkdown, errorToMarkdown, routeQuestion, riskDots, md } = format;

async function answers() {
  const s = await startFake();
  try {
    const lm = new Lumantir({ apiKey: KEY, baseUrl: s.url });
    return { world: await lm.now(), briefing: await lm.briefing(), watch: await lm.watch("hormuz"), worry: await lm.worry("oil"), whatif: await lm.whatif("Hormuz strait closes") };
  } finally {
    await s.close();
  }
}

test("now markdown", async () => {
  const { world } = await answers();
  const out = worldToMarkdown(world);
  assert.ok(out.includes("**L U M A N T I R**"));
  assert.ok(out.includes("🟠🟠🟠⚫⚫  Risk 3/5 elevated"));
  assert.ok(out.includes("# Shipping slows near two straits"));
  assert.ok(out.includes("| Sea traffic | Red Sea | **6/10** | above normal |"));
  assert.ok(out.includes("### WHAT TO WATCH"));
  assert.ok(out.includes("- Will oil close the month above 80? — 59% no (due 2026-12-31)"));
  assert.ok(out.includes("🟢 live"));
  assert.ok(!out.includes("SHOULD NEVER"));
});

test("report markdown", async () => {
  const { briefing, watch, worry, whatif } = await answers();
  const b = reportToMarkdown(briefing);
  assert.ok(b.includes("today's briefing · 2026-12-05"));
  assert.ok(b.includes("### HOTTEST CONFLICTS") && b.includes("- Alpha: more war in 3 months (64%)"));
  const w = reportToMarkdown(watch);
  assert.ok(w.includes("### 🔒 SKY") && w.includes("_This part needs the Agents plan."));
  assert.ok(reportToMarkdown(worry).includes("- Oil: down (57% not up)"));
  assert.ok(reportToMarkdown(whatif).includes("### SIMULATION"));
  for (const r of [b, w]) assert.ok(!r.includes("SHOULD NEVER"));
});

test("markdown escapes formatting characters", () => {
  assert.equal(md("a *b* [c](d) <x> #1 | `e`"), "a \\*b\\* \\[c\\](d) \\<x\\> \\#1 \\| \\`e\\`");
  const out = reportToMarkdown({ kind: "worry", subject: "x", headline: "<script>", sections: [], updatedAt: null });
  assert.ok(out.includes("# \\<script\\>"));
  assert.ok(errorToMarkdown("No key").includes("[Get your key](https://lumantir.com/en/agente/)"));
});

test("risk dots", () => {
  assert.equal(riskDots(1), "🟢⚫⚫⚫⚫");
  assert.equal(riskDots(5), "🔴🔴🔴🔴🔴");
  assert.equal(riskDots(null), "⚫⚫⚫⚫⚫");
});

test("question routing", () => {
  assert.deepEqual(routeQuestion("What if Hormuz closes for 14 days?"), { kind: "whatif", arg: "Hormuz closes for 14 days" });
  assert.deepEqual(routeQuestion("what if the red sea closes"), { kind: "whatif", arg: "the red sea closes" });
  assert.deepEqual(routeQuestion("Should I worry about oil?"), { kind: "worry", arg: "oil" });
  assert.deepEqual(routeQuestion("should i be worried about Taiwan"), { kind: "worry", arg: "Taiwan" });
  assert.deepEqual(routeQuestion("worry gold"), { kind: "worry", arg: "gold" });
  assert.deepEqual(routeQuestion("Black  Sea"), { kind: "watch", arg: "Black Sea" });
  assert.deepEqual(routeQuestion("the baltic"), { kind: "watch", arg: "baltic" });
  assert.deepEqual(routeQuestion("watch Brazil"), { kind: "watch", arg: "Brazil" });
  assert.deepEqual(routeQuestion("oil"), { kind: "worry", arg: "oil" });
  assert.deepEqual(routeQuestion("what if"), { kind: "whatif", arg: "what if" });
});
