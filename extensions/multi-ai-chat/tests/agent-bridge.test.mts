import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { handleAgentRequest } from "../src/lib/agent-bridge.ts";

async function bridge(t: TestContext, request: string) {
  const directory = await mkdtemp(join(tmpdir(), "agent-bridge-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const id = randomUUID();
  await writeFile(join(directory, `${id}.request.json`), request);
  const response = async () =>
    JSON.parse(await readFile(join(directory, `${id}.response.json`), "utf8"));
  return { directory, id, response };
}

test("writes the result of an agent request", async (t) => {
  const { directory, id, response } = await bridge(t, '{"action":"list"}');
  await handleAgentRequest(directory, id, async ({ action }) => ({ action }));
  assert.deepEqual(await response(), { ok: true, result: { action: "list" } });
});

test("reports failed and malformed requests to the agent", async (t) => {
  const failed = await bridge(t, '{"action":"list"}');
  await handleAgentRequest(failed.directory, failed.id, async () => {
    throw new Error("Storage unavailable");
  });
  assert.deepEqual(await failed.response(), {
    ok: false,
    error: "Storage unavailable",
  });

  const malformed = await bridge(t, "{}");
  await handleAgentRequest(malformed.directory, malformed.id, async () => {
    assert.fail("must not run");
  });
  assert.equal((await malformed.response()).ok, false);
});

test("runs a request once and only with a valid ID", async (t) => {
  const { directory, id } = await bridge(t, '{"action":"list"}');
  let runs = 0;
  const run = async () => ++runs;
  await assert.rejects(handleAgentRequest(directory, `../${id}`, run));
  await assert.rejects(handleAgentRequest(directory, undefined, run));
  await assert.rejects(handleAgentRequest(directory, randomUUID(), run));
  assert.equal(runs, 0);

  await handleAgentRequest(directory, id, run);
  await assert.rejects(handleAgentRequest(directory, id, run));
  assert.equal(runs, 1);
});

test("writes no response after the agent stops waiting", async (t) => {
  const { directory, id } = await bridge(t, '{"action":"list"}');
  await handleAgentRequest(directory, id, async () => {
    await rm(join(directory, `${id}.running.json`));
  });
  assert.deepEqual(await readdir(directory), []);
});

test("explains a request that was already handled", async (t) => {
  const { directory, id } = await bridge(t, '{"action":"list"}');
  await handleAgentRequest(directory, id, async () => true);
  await assert.rejects(handleAgentRequest(directory, id, async () => true), {
    message: "This Agent Bridge request was already handled or removed",
  });
});
