// Tests for the vendored Lumantir client (src/lumantir.ts, compiled to out/lumantir.js) against a local fake server.
import test from "node:test";
import assert from "node:assert/strict";
import lumantir from "../out/lumantir.js";
import { KEY, startFake } from "./fake-server.mjs";

const { Lumantir, AuthError, PlanError, RateLimitError, LumantirError, ToolUnavailable, resolveRegion, keywords, MSG_DAY } = lumantir;

async function withServer(opts, fn) {
  const s = await startFake(opts);
  try {
    await fn(s, new Lumantir({ apiKey: KEY, baseUrl: s.url, cacheTtlMs: 0 }));
  } finally {
    await s.close();
  }
}

test("wire format", () =>
  withServer({}, async (s, lm) => {
    await lm.now();
    const c = s.calls[0];
    assert.equal(c.headers.authorization, `Bearer ${KEY}`);
    assert.ok(c.headers.accept.includes("application/json") && c.headers.accept.includes("text/event-stream"));
    assert.equal(c.headers["mcp-protocol-version"], "2025-06-18");
    assert.equal(c.headers["content-type"], "application/json");
    assert.equal(c.headers["accept-language"], "en");
    assert.equal(c.body.method, "tools/call");
    assert.equal(c.body.jsonrpc, "2.0");
    assert.deepEqual(c.body.params, { name: "estado_do_mundo", arguments: { lingua: "en" } });
  }));

test("now", () =>
  withServer({}, async (_s, lm) => {
    const w = await lm.now();
    assert.equal(w.riskLevel, 3);
    assert.equal(w.riskOf, 5);
    assert.equal(w.riskName, "elevated");
    assert.ok(w.answer.startsWith("Risk 3"));
    assert.equal(w.levels[0].level, 7);
    assert.deepEqual(w.watch, ["Red Sea crossings", "Oil above its 3-month range"]);
    assert.equal(w.forecasts[0].chancePct, 41);
    assert.equal(w.warArrow, "mais");
    assert.equal(w.warChancePct, 58);
    assert.ok(!JSON.stringify(w).includes("SHOULD NEVER"));
  }));

test("no key: refuses before any request", () =>
  withServer({}, async (s) => {
    await assert.rejects(new Lumantir({ baseUrl: s.url }).now(), (e) => e instanceof AuthError && e.message.includes("lumantir.com/en/agente"));
    assert.equal(s.calls.length, 0);
  }));

test("bad key", () =>
  withServer({}, async (s) => {
    await assert.rejects(new Lumantir({ apiKey: "lum_wrong", baseUrl: s.url }).now(), AuthError);
  }));

test("plan error message", () =>
  withServer({}, async (_s, lm) => {
    await assert.rejects(lm.call("navios", { area: "ormuz" }), (e) => e instanceof PlanError && !/free/i.test(e.message));
  }));

test("watch on the entry plan locks paid sections", () =>
  withServer({}, async (s, lm) => {
    const r = await lm.watch("hormuz");
    const keys = Object.fromEntries(r.sections.map((x) => [x.key, x]));
    assert.ok(keys.tension.locked && keys.sky.locked && keys.sea.locked);
    assert.ok(!keys.events.locked && keys.events.points[0].startsWith("Port closed"));
    assert.ok(r.headline.startsWith("4 events"));
    const args = Object.fromEntries(s.calls.map((c) => [c.body.params.name, c.body.params.arguments]));
    assert.equal(args.ceu.area, "ormuz");
    assert.equal(args.ceu.limite, 5);
    assert.equal(args.tensao.regiao, "golfo_persico");
    assert.equal(args.eventos.regiao, "oriente_medio");
    assert.equal(args.eventos.horas, 24);
  }));

test("watch on the paid plan", () =>
  withServer({ plan: "agents" }, async (_s, lm) => {
    const r = await lm.watch("Taiwan");
    assert.deepEqual(r.sections.map((x) => x.key), ["tension", "conflict", "sky", "sea", "events"]);
    assert.ok(r.headline.startsWith("Persian Gulf"));
    assert.deepEqual(r.sections[0].points, ["Score from 0 to 100."]);
    assert.deepEqual(r.sections[1].points, ["Taipei · 08:10"]);
  }));

test("worry", () =>
  withServer({}, async (_s, lm) => {
    const r = await lm.worry("oil");
    assert.deepEqual(r.sections.map((x) => x.key), ["forecasts", "markets"]);
    assert.ok(r.sections[0].points[0].includes("59% no"));
    assert.equal(r.sections[1].points[1], "Oil: down (57% not up)");
    assert.equal(r.sections[1].points[0], "Gold: up (62% up)");
  }));

test("worry with nothing found", () =>
  withServer({}, async (_s, lm) => {
    const r = await lm.worry("zzz");
    assert.deepEqual(r.sections, []);
    assert.ok(r.headline.includes("Nothing on the Oracle's radar"));
  }));

test("whatif falls back to forecasts", () =>
  withServer({}, async (s, lm) => {
    const r = await lm.whatif("What if the strait closes for 14 days");
    assert.equal(s.tools()[0], "e_se");
    assert.ok(!("dias" in s.calls[0].body.params.arguments));
    assert.equal(r.sections[0].key, "forecasts");
    assert.equal(s.calls[1].body.params.arguments.busca, "strait");
    const note = r.sections[r.sections.length - 1];
    assert.equal(note.key, "note");
    assert.equal(note.title, "Simulation");
    assert.ok(note.text.includes("lumantir.com"));
  }));

test("briefing", () =>
  withServer({}, async (s, lm) => {
    const r = await lm.briefing();
    assert.deepEqual(r.sections.map((x) => x.key), ["risk", "conflicts", "markets", "watch", "track"]);
    assert.equal(r.sections[0].title, "Risk 3/5");
    assert.equal(r.sections[1].points[0], "Alpha: more war in 3 months (64%)");
    assert.equal(r.headline, "Shipping slows near two straits");
    assert.equal(r.subject, "2026-12-05");
    assert.deepEqual([...s.tools()].sort(), ["estado_do_mundo", "guerras", "mercados", "placar"]);
  }));

test("server-sent events answers", () =>
  withServer({ sse: true }, async (_s, lm) => {
    assert.equal((await lm.now()).riskLevel, 3);
  }));

test("unreachable", async () => {
  const lm = new Lumantir({ apiKey: KEY, baseUrl: "http://127.0.0.1:9/mcp", timeoutMs: 2000 });
  await assert.rejects(lm.now(), (e) => e instanceof LumantirError && e.message.includes("Could not reach"));
});

test("cache reuses an identical answer", async () => {
  const s = await startFake();
  try {
    let t = 0;
    const lm = new Lumantir({ apiKey: KEY, baseUrl: s.url, cacheTtlMs: 1000, now: () => t });
    await lm.now();
    await lm.briefing();
    assert.equal(s.tools().filter((x) => x === "estado_do_mundo").length, 1);
    t = 5000;
    await lm.now();
    assert.equal(s.tools().filter((x) => x === "estado_do_mundo").length, 2);
  } finally {
    await s.close();
  }
});

function fakeFetch(status, body, headers = {}) {
  return async () => ({
    status,
    headers: { get: (n) => headers[n.toLowerCase()] ?? null },
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  });
}

test("HTTP 429 and day limit become RateLimitError", async () => {
  const a = new Lumantir({ apiKey: KEY, fetch: fakeFetch(429, "", { "retry-after": "30" }) });
  await assert.rejects(a.now(), (e) => e instanceof RateLimitError && e.retryAfter === 30);
  const day = { jsonrpc: "2.0", id: 1, result: { isError: true, content: [{ type: "text", text: "You used today's requests." }] } };
  const b = new Lumantir({ apiKey: KEY, fetch: fakeFetch(200, day, { "content-type": "application/json" }) });
  await assert.rejects(b.now(), (e) => e instanceof RateLimitError && e.message === MSG_DAY);
});

test("JSON-RPC method errors naming the tool become ToolUnavailable", async () => {
  const body = { jsonrpc: "2.0", id: 1, error: { code: -32602, message: "Tool e_se is not available" } };
  const lm = new Lumantir({ apiKey: KEY, fetch: fakeFetch(200, body, { "content-type": "application/json" }) });
  await assert.rejects(lm.call("e_se"), ToolUnavailable);
});

test("structuredContent wins, plain text falls back to resposta", async () => {
  const sc = { jsonrpc: "2.0", id: 1, result: { structuredContent: { resposta: "hi" }, content: [{ type: "text", text: "{}" }] } };
  assert.equal((await new Lumantir({ apiKey: KEY, fetch: fakeFetch(200, sc) }).call("x")).resposta, "hi");
  const plain = { jsonrpc: "2.0", id: 1, result: { structuredContent: {}, content: [{ type: "text", text: "just words" }] } };
  assert.equal((await new Lumantir({ apiKey: KEY, fetch: fakeFetch(200, plain) }).call("x")).resposta, "just words");
});

test("regions and keywords", () => {
  assert.equal(resolveRegion("Black  Sea").tension, "mar_negro");
  assert.deepEqual(resolveRegion("Brazil"), { area: "Brazil", tension: "Brazil", country: "Brazil" });
  assert.deepEqual(keywords("What if the strait closes for 14 days"), ["strait"]);
  assert.deepEqual(keywords("Hormuz port shipping"), ["shipping", "hormuz", "port"]);
  assert.deepEqual(keywords("São Paulo port"), ["paulo", "port", "são"]);
});
