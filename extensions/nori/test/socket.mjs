import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { request, time } from "../src/nori.ts";

test("the bridge accepts split replies and reports errors without replaying edits", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "nori-"));
  const home = process.env.HOME;
  process.env.HOME = dir;
  const folder = join(dir, ".nori-api");
  await mkdir(folder, { mode: 0o700 });
  const seen = [];
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    let text = "";
    socket.on("data", (chunk) => (text += chunk));
    socket.on("end", () => {
      const message = JSON.parse(text);
      seen.push(message);
      if (message.op === "search") {
        socket.write('{"data":[');
        socket.end('{"title":"星"}]}');
      } else if (message.op === "edit") socket.end('{"error":"Queue changed"}');
      else socket.end("{");
    });
  });
  t.after(async () => {
    process.env.HOME = home;
    server.close();
    await rm(dir, { recursive: true, force: true });
  });
  await assert.rejects(
    request("now"),
    /Open nori.*Local API.*Settings → Library/,
  );
  server.listen(join(folder, "active"));
  await once(server, "listening");
  assert.deepEqual(await request("search", { query: "星" }), [{ title: "星" }]);
  await assert.rejects(
    request("edit", { revision: "old", index: 3, action: "remove" }),
    /Queue changed/,
  );
  await assert.rejects(request("week"), /No response/);
  assert.deepEqual(seen, [
    { op: "search", query: "星" },
    { op: "edit", revision: "old", index: 3, action: "remove" },
    { op: "week" },
  ]);
});
test("listening time stays compact on small cards", () => {
  assert.deepEqual([0, 20, 60000, 3600000, 7320000].map(time), [
    "0m",
    "<1m",
    "1m",
    "1h",
    "2h 2m",
  ]);
});
