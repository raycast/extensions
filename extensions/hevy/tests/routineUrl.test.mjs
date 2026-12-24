import assert from "node:assert/strict";
import test from "node:test";
import { getRoutineUrl } from "../src/lib/helpers/routineUrl.ts";

const uuid = "00000000-0000-4000-8000-000000000001";

test("resolves the UUID to the share link published by Hevy", async (t) => {
  const url = "https://hevy.com/routine/Abc123xyz45";
  t.mock.method(globalThis, "fetch", async (input) => {
    assert.equal(input, `https://hevy.com/routine/${uuid}`);
    return new Response(`<link href="${url}" rel="canonical" />`);
  });

  assert.equal(await getRoutineUrl(uuid), url);
});

test("rejects missing, untrusted and UUID-only links", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch");
  for (const href of ["", "https://other.example/routine/Abc123xyz45", `https://hevy.com/routine/${uuid}`]) {
    fetchMock.mock.mockImplementation(async () => new Response(`<link rel="canonical" href="${href}">`));
    await assert.rejects(getRoutineUrl(uuid), /share link/);
  }
});
