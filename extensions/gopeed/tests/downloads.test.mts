import assert from "node:assert/strict";
import test from "node:test";
import {
  AuthenticationError,
  addTask,
  baseURL,
  listTasks,
  updateTask,
  validLink,
} from "../src/client.ts";
import {
  control,
  formatSize,
  percentage,
  speed,
  transferSize,
} from "../src/display.ts";

const config = { server: "http://127.0.0.1:9999/", token: "test-token" };
const task = {
  id: "test-1",
  name: "sample.zip",
  status: "running",
  meta: {
    res: { size: 16777216 },
    opts: { path: "/tmp/qa" },
    req: { url: "https://example.test/a?token=private" },
  },
  progress: { speed: 524288, downloaded: 8388608 },
};

test("active, paused and finished downloads have different controls and reliable speeds", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      code: 0,
      data: [
        { ...task, id: "done", status: "done" },
        { ...task, id: "pause", status: "pause" },
        task,
      ],
    }),
  );
  const result = await listTasks(config);
  assert.deepEqual(
    result.map((t) => t.status),
    ["running", "pause", "done"],
  );
  assert.deepEqual(result.map(speed), ["512 KB/s", undefined, undefined]);
  assert.deepEqual(result.map(percentage), ["50%", "50%", "100%"]);
  assert.deepEqual(result.map(control), ["pause", "continue", undefined]);
  assert.equal(transferSize(result[0]), "8 MB / 16 MB");
  assert.equal(result[2].file, "/tmp/qa/sample.zip");
  assert.equal(result[0].file, undefined);
  assert.ok(!JSON.stringify(result).includes("private"));
});

test("unknown sizes, oversized progress and queued downloads don't create false percentages", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      code: 0,
      data: [{ ...task, meta: null, status: "wait", progress: null }],
    }),
  );
  const [item] = await listTasks(config);
  assert.equal(percentage(item), undefined);
  assert.equal(percentage({ ...item, size: 123, downloaded: 123 }), "99%");
  assert.equal(transferSize(item), undefined);
  assert.equal(formatSize(0), "0 B");
  assert.equal(formatSize(1536), "1.5 KB");
  assert.equal(control({ ...item, status: "unexpected" }), undefined);
});

test("failed downloads use resource names and offer retry without exposing source links", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      code: 0,
      data: [
        {
          ...task,
          name: "",
          status: "error",
          meta: { ...task.meta, res: { files: [{ name: "photo.jpg" }] } },
        },
      ],
    }),
  );
  const [item] = await listTasks(config);
  assert.equal(item.name, "photo.jpg");
  assert.equal(control(item), "continue");
  assert.equal(speed(item), undefined);
  assert.equal(item.file, undefined);
  assert.equal(JSON.stringify(item).includes("private"), false);
});

test("remote tasks and untrusted names have no Finder actions", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      code: 0,
      data: [
        { ...task, status: "done" },
        { ...task, id: "test2", name: "../other", status: "done" },
      ],
    }),
  );
  assert.equal(
    (await listTasks({ server: "https://files.example.test" }))[0].file,
    undefined,
  );
  assert.equal((await listTasks(config))[1].file, undefined);
});

test("only explicit web and magnet links without credentials can be submitted", () => {
  for (const good of [
    "https://example.com/archive.zip?exp=1&sig=a%2Bb",
    " http://127.0.0.1:8080/a.zip ",
    "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567",
  ])
    assert.ok(validLink(good));
  for (const bad of [
    "file:///etc/hosts",
    "data:,html",
    "http:example.test",
    "not url",
    "https://name:secret@files.test/a",
    "magnet:?dn=test",
    "https://example.com/with space",
  ])
    assert.equal(validLink(bad), false);
  for (const bad of [
    "http://example.test",
    "file:///tmp/x",
    "https://a@b.test",
    "https://files.test/?token=key",
  ])
    assert.throws(() => baseURL(bad));
});

test("requests authenticate by header and submit only the exact URL", async (t) => {
  const target = "https://example.test/file.zip?signature=a%2B9";
  const seen: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init: RequestInit) => {
      const url = new URL(input);
      assert.equal(new Headers(init.headers).get("X-Api-Token"), "test-token");
      assert.equal(url.search, "");
      assert.equal(init.redirect, "error");
      seen.push(init.method + " " + url.pathname);
      if (init.method === "POST")
        assert.deepEqual(JSON.parse(init.body as string), {
          req: { url: target },
        });
      return Response.json({
        code: 0,
        data: init.method === "POST" ? "Task_x-1" : null,
      });
    },
  );
  const id = await addTask(config, target);
  await updateTask(config, id, "pause");
  await updateTask(config, id, "continue");
  await assert.rejects(updateTask(config, "../escape", "pause"));
  await assert.rejects(addTask(config, "file:///etc/hosts"));
  assert.deepEqual(seen, [
    "POST /api/v1/tasks",
    "PUT /api/v1/tasks/Task_x-1/pause",
    "PUT /api/v1/tasks/Task_x-1/continue",
  ]);
});

test("task lists distinguish an empty queue, API errors and invalid responses", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ code: 0, data: [] }),
  );
  assert.deepEqual(await listTasks(config), []);
  mock.mock.mockImplementation(async () =>
    Response.json({ code: 1, msg: "private error" }),
  );
  await assert.rejects(listTasks(config), /code 1/);
  mock.mock.mockImplementation(
    async () => new Response("invalid credentials", { status: 401 }),
  );
  await assert.rejects(listTasks(config), AuthenticationError);
  mock.mock.mockImplementation(async () =>
    Response.json({ code: 0, data: null }),
  );
  await assert.rejects(listTasks(config), /Gopeed API/);
});

test("an ambiguous submission failure never retries the POST", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("transport failure");
  });
  await assert.rejects(
    addTask(config, "https://example.test/a"),
    /queue before trying again/,
  );
  assert.equal(mock.mock.callCount(), 1);
});
