import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanCookie, cleanToken, parseItems, DriveError } from "../src/drive.ts";

test("Open and cookie responses map separately and retain long string IDs", () => {
  const long = "2500012345678901234";
  assert.deepEqual(parseItems({ state:true,count:2,data:[{fn:"目录",fc:"0",fid:long}] }, "open", 0, 1), {
    items:[{id:long,name:"目录",folder:true,size:undefined}],next:1
  });
  assert.deepEqual(parseItems({state:true,count:"2",data:[{n:"file.txt",fid:long,cid:"0",s:"42"}]}, "cookie", 1, 1), {
    items:[{id:long,name:"file.txt",folder:false,size:42}],next:undefined
  });
  assert.equal(parseItems({state:true,count:1,data:[{n:"folder",cid:long}]}, "cookie", 0, 1).items[0].folder, true);
});

test("failed and malformed responses do not look like an empty directory", () => {
  assert.throws(() => parseItems({state:false,code:40140116,data:[]}, "open", 0, 50), (e) => e instanceof DriveError && e.auth);
  assert.throws(() => parseItems({state:true,data:{}}, "open", 0, 50), DriveError);
  assert.throws(() => parseItems({state:true,data:[{fn:"invalid",fc:"1",fid:9007199254740992}]}, "open", 0, 50), DriveError);
  assert.deepEqual(parseItems({state:true,count:0,data:[]}, "cookie", 0, 50), {items:[],next:undefined});
});

test("rejects unknown cookie fields, duplicate keys, empty and injected credentials", () => {
  assert.equal(cleanCookie(" UID=100_A1; CID=abc; SEID=xyz; "), "UID=100_A1; CID=abc; SEID=xyz");
  assert.throws(() => cleanCookie("UID=1; CID=x; SEID=y; Password=z"), DriveError);
  assert.throws(() => cleanCookie("UID=1; UID=2; CID=x; SEID=y"), DriveError);
  assert.throws(() => cleanCookie("UID=1; CID=x; SEID=y\r\nA:B"), DriveError);
  assert.throws(() => cleanToken("x\nAuthorization:y"), DriveError);
  assert.throws(() => cleanToken(""), DriveError);
});

test("an idle successful QR long poll is still waiting, not confirmed", async (t) => {
  const { qrStatus } = await import("../src/drive.ts");
  const response = t.mock.method(globalThis, "fetch", async () => Response.json({ state: 1 }));
  assert.equal(await qrStatus({ uid: "fixture", time: "1", sign: "fixture" }), 0);
  assert.equal(response.mock.callCount(), 1);
});

test("migrates one existing login and switches without a shadow session", async () => {
  const { createSessionStore } = await import("../src/session-store.ts");
  const entries = new Map<string, string>();
  const fakeCookie = { method: "cookie", cookie: "test-only" } as const;
  const fakeOpen = { method: "open", access: "test-only", refresh: "old" } as const;
  const local = createSessionStore({ get: async (k) => entries.get(k), set: async (k, v) => { entries.set(k, v); }, remove: async (k) => { entries.delete(k); } });
  entries.set("session.cookie", JSON.stringify(fakeCookie));
  entries.set("session.open", JSON.stringify(fakeOpen));
  assert.deepEqual(await local.get(), fakeCookie);
  assert.equal(entries.size, 1);
  await local.set(fakeOpen);
  assert.deepEqual(await local.get(), fakeOpen);
  assert.equal(entries.size, 1);
  await local.clear();
  assert.equal(await local.afterRefresh("old", { ...fakeOpen, refresh: "new" }), false);
  assert.equal(await local.get(), undefined);
  assert.equal(entries.size, 0);
});

test("cloud submission checks current tasks first and is sent at most once", async (t) => {
  const { submitCloudTask } = await import("../src/drive.ts");
  const hash = "a".repeat(40);
  const cookie = { method: "cookie", cookie: "UID=1; CID=test; SEID=test" } as const;
  const calls: string[] = [];
  let accepted = false;
  t.mock.method(globalThis, "fetch", async (target: URL, init: RequestInit) => {
    if (target.pathname.includes("downpath")) return Response.json({ state: true, data: [{ file_id: "42", user_id: "1" }] });
    const action = target.searchParams.get("ac") ?? "";
    calls.push(action);
    if (action === "space") return Response.json({ state: true, sign: "fixture", time: 1 });
    if (action === "task_lists") return Response.json({ state: true, tasks: accepted ? [{ info_hash: hash, percentDone: 10, status: 1 }] : [] });
    assert.equal(action, "add_task_url");
    assert.equal((init.body as URLSearchParams).get("wp_path_id"), "42");
    accepted = true;
    return Response.json({ state: true });
  });
  const magnet = "magnet:?xt=urn:btih:" + hash;
  assert.equal((await submitCloudTask(cookie, magnet)).receipt, "accepted");
  assert.equal((await submitCloudTask(cookie, magnet)).receipt, "existing");
  assert.equal(calls.filter((c) => c === "add_task_url").length, 1);
});

test("preview metadata stays scoped; executable and active SVG content have no local preview", async () => {
  const { previewInfo, videoPlayer, webFolder, inlineText, imageExtension, transferURL } = await import("../src/drive.ts");
  const item = parseItems({ state:true,data:[{n:"Demo.PNG",fid:"75",s:"32",pc:"abc123thecode"}] }, "cookie", 0, 50).items[0];
  assert.equal(item.pickcode, "abc123thecode");
  assert.equal(previewInfo(item)?.kind, "image");
  assert.equal(previewInfo({ ...item, name: "active.svg" }), undefined);
  assert.equal(previewInfo({ ...item, name: "installer.app" }), undefined);
  assert.equal(inlineText(Buffer.from("[link](https://invalid.test)\n\x60\x60\x60")), "\x60\x60\x60\x60\n[link](https://invalid.test)\n\x60\x60\x60\n\x60\x60\x60\x60");
  assert.throws(() => imageExtension(Buffer.from("<svg></svg>")), DriveError);
  assert.equal(imageExtension(Buffer.from([137,80,78,71,13,10,26,10])), "png");
  assert.throws(() => transferURL("https://115.com.example.org/file"), DriveError);
  assert.throws(() => transferURL("https://secret@115.com/file"), DriveError);
  assert.equal(new URL(webFolder("12&fake=1")).searchParams.get("cid"), "0");
  assert.equal(new URL(videoPlayer(item)!).hostname, "115.com");
});

test("web preview does not carry login to CDN and enforces the body size limit", async (t) => {
  const { readPreview } = await import("../src/drive.ts");
  const item = { id: "55", name: "a.txt", folder: false, pickcode: "fixturecode" };
  const session = { method: "cookie", cookie: "UID=1; CID=test; SEID=test" } as const;
  let large = false;
  const fetcher = t.mock.method(globalThis, "fetch", async (url: URL, request: RequestInit) => {
    const headers = new Headers(request.headers);
    if (url.hostname === "webapi.115.com") {
      assert.ok(headers.has("cookie"));
      return Response.json({ state: true, file_url: "https://cdn.115cdn.net/file" });
    }
    assert.equal(url.hostname, "cdn.115cdn.net");
    assert.equal(request.redirect, "manual");
    assert.equal(headers.has("cookie"), false);
    assert.equal(headers.has("authorization"), false);
    return new Response(large ? Buffer.alloc(200_000) : "small text");
  });
  assert.equal((await readPreview(session, item, new AbortController().signal)).buffer.toString(), "small text");
  large = true;
  await assert.rejects(readPreview(session, item, new AbortController().signal), /预览上限/);
  await assert.rejects(readPreview(session, {...item, size: 200_000}, new AbortController().signal), /预览上限/);
  assert.equal(fetcher.mock.callCount(), 4);
});

test("Open preview obtains a signed direct link without forwarding the bearer token", async (t) => {
  const { readPreview } = await import("../src/drive.ts");
  const item = { id: "55", name: "a.txt", folder: false, pickcode: "fixturecode" };
  const session = { method: "open", access: "secret", refresh: "test" } as const;
  t.mock.method(globalThis, "fetch", async (url: URL, request: RequestInit) => {
    const headers = new Headers(request.headers);
    if (url.hostname === "proapi.115.com") {
      assert.equal(headers.get("authorization"), "Bearer secret");
      assert.equal((request.body as URLSearchParams).get("pick_code"), item.pickcode);
      return Response.json({ state: true, data: { "55": { url: { url: "https://cdn.115cdn.net/file" } } } });
    }
    assert.equal(url.hostname, "cdn.115cdn.net");
    assert.equal(headers.has("authorization"), false);
    return new Response("open text");
  });
  assert.equal((await readPreview(session, item, new AbortController().signal)).buffer.toString(), "open text");
});

test("clipboard prefill accepts only a single valid magnet and preserves parameters", async () => {
  const { clipboardMagnet, getMagnet } = await import("../src/drive.ts");
  const magnet = "magnet:?xt=urn:btih:" + "A".repeat(32) + "&dn=example%20name";
  assert.equal(clipboardMagnet("  " + magnet + "\n"), magnet);
  assert.equal(getMagnet(magnet).hash, "0".repeat(40));
  for (const input of [undefined, "", "https://example.org", "magnet:?xt=urn:btih:bad",
    magnet + "\n" + magnet, magnet + " private text", magnet + "&xt=urn:btih:" + "b".repeat(40)]) {
    assert.equal(clipboardMagnet(input), "");
  }
});

test("task list handles pagination, progress, invalid data and failed requests", async () => {
  const { parseCloudTasks, taskStatus } = await import("../src/drive.ts");
  const data = { page_count: "2", tasks: [
    { name: "A", status: "1", percent_done: "32.5" },
    { name: "B", status: 2 },
    { name: "C", status: -1 },
    { name: "D", status: 0, percentDone: 0 },
    { name: "E", percentDone: 200 },
  ] };
  const first = parseCloudTasks({ state: true, data }, 1);
  assert.equal(first.hasNext, true);
  assert.deepEqual(first.items.map(taskStatus), ["下载中 · 32.5%", "已完成", "下载失败", "等待中 · 0%", "状态未知"]);
  assert.equal(parseCloudTasks(data, 2).hasNext, false);
  assert.throws(() => parseCloudTasks({ state: false, tasks: [] }, 1), DriveError);
  assert.throws(() => parseCloudTasks({ tasks: [null] }, 1), DriveError);
});

test("uncertain submission is checked without repeating the write", async (t) => {
  const { submitCloudTask, listCloudTasks } = await import("../src/drive.ts");
  const cookie = { method: "cookie", cookie: "UID=1; CID=test; SEID=test" } as const;
  const magnet = "magnet:?xt=urn:btih:" + "b".repeat(40) + "&dn=demo";
  const pages: string[] = [];
  const submissions: string[] = [];
  t.mock.method(globalThis, "fetch", async (target: URL, init: RequestInit) => {
    if (target.pathname.includes("downpath")) return Response.json({ file_id: "42", user_id: "1" });
    const body = init.body as URLSearchParams;
    switch (target.searchParams.get("ac")) {
      case "space": return Response.json({ sign: "fixture", time: 1 });
      case "task_lists":
        pages.push(body.get("page")!);
        return Response.json({ state: true, tasks: [] });
      case "add_task_url":
        submissions.push(body.get("url")!);
        throw new Error("connection lost");
      default: throw new Error("unexpected request");
    }
  });
  await assert.rejects(listCloudTasks({ method: "open", access: "fake", refresh: "fake" }), DriveError);
  await listCloudTasks(cookie, 2);
  assert.deepEqual(submissions, []);
  assert.equal((await submitCloudTask(cookie, magnet)).receipt, "unknown");
  assert.deepEqual(pages, ["2", "1", "1"]);
  assert.deepEqual(submissions, [magnet]);
});

test("destination survives reopening, stays account-specific and can be reset", async () => {
  const { createSessionStore } = await import("../src/session-store.ts");
  const { webAccount } = await import("../src/drive.ts");
  const entries = new Map<string, string>();
  const storage = {
    get: async (key: string) => entries.get(key),
    set: async (key: string, value: string) => { entries.set(key, value); },
    remove: async (key: string) => { entries.delete(key); },
  };
  const uid = webAccount({ method: "cookie", cookie: "CID=test; UID=123_A1_fixture; SEID=test" });
  assert.equal(uid, "123");
  const folder = { id: "2500012345678901234", path: "我的网盘 / A / B" };
  await createSessionStore(storage).setDestination(uid, folder);
  const reopened = createSessionStore(storage);
  assert.deepEqual(await reopened.getDestination(uid), folder);
  assert.equal(await reopened.getDestination("456"), undefined);
  await reopened.setDestination(uid);
  assert.equal(await reopened.getDestination(uid), undefined);
  entries.set("cloud.folder.123", '{"id":"bad","path":"A"}');
  await assert.rejects(reopened.getDestination(uid));
});

test("cloud tasks use the validated folder, including root, and never fall back on mismatch", async (t) => {
  const { submitCloudTask } = await import("../src/drive.ts");
  const session = { method: "cookie", cookie: "UID=123_A1; CID=test; SEID=test" } as const;
  const magnet = "magnet:?xt=urn:btih:" + "a".repeat(40);
  const folder = "2500012345678901234";
  const writes: string[] = [];
  let uid = "123";
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    if (url.pathname.includes("downpath")) return Response.json({ file_id: "42", user_id: uid });
    if (url.pathname === "/files") {
      const cid = url.searchParams.get("cid");
      if (cid === "404") return Response.json({ state: false });
      return Response.json({ state: true, data: [], path: [{ cid: cid === "999" ? "0" : cid }] });
    }
    switch (url.searchParams.get("ac")) {
      case "space": return Response.json({ sign: "fixture", time: 1 });
      case "task_lists": return Response.json({ tasks: [] });
      case "add_task_url":
        writes.push((init.body as URLSearchParams).get("wp_path_id")!);
        return Response.json({ state: true });
      default: throw new Error("unexpected request");
    }
  });
  await submitCloudTask(session, magnet, folder);
  await submitCloudTask(session, magnet, "0");
  await assert.rejects(submitCloudTask(session, magnet, "404"), /保存目录/);
  await assert.rejects(submitCloudTask(session, magnet, "999"), /保存目录/);
  uid = "456";
  await assert.rejects(submitCloudTask(session, magnet, folder), /账号/);
  assert.deepEqual(writes, [folder, "0"]);
});

test("create a folder under the chosen parent and reopen it with its full path", async (t) => {
  const { createFolder, listLive } = await import("../src/drive.ts");
  const { createSessionStore } = await import("../src/session-store.ts");
  const entries = new Map<string, string>();
  const storage = {
    get: async (key: string) => entries.get(key),
    set: async (key: string, value: string) => { entries.set(key, value); },
    remove: async (key: string) => { entries.delete(key); },
  };
  const session = { method: "cookie", cookie: "UID=123_A1; CID=test; SEID=test" } as const;
  const cid = "2500012345678901234";
  const name = "示例 & 资料";
  const writes: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    if (url.pathname === "/files/add") {
      writes.push(String(init.body));
      assert.equal(url.origin, "https://webapi.115.com");
      assert.equal(init.method, "POST");
      return Response.json({ state: true, cid, pid: "42", cname: name });
    }
    assert.equal(url.searchParams.get("cid"), cid);
    return Response.json({ state: true, data: [], path: [
      { cid: 0 }, { cid: "42", name: "A" }, { cid, name },
    ] });
  });
  const child = await createFolder(session, "42", "  " + name + "  ");
  assert.deepEqual(child, { id: cid, name });
  assert.deepEqual(writes, [new URLSearchParams({ pid: "42", cname: name }).toString()]);
  const target = { id: child.id, path: "我的网盘 / A / " + child.name };
  await createSessionStore(storage).setDestination("123", target);
  const saved = await createSessionStore(storage).getDestination("123");
  assert.deepEqual(saved, target);
  const page = await listLive(session, saved.id, 0);
  assert.deepEqual(page.trail, [{ id: "0", path: "我的网盘" }, { id: "42", path: "我的网盘 / A" }, target]);
});

test("folder creation rejects invalid names and unconfirmed writes without automatic retries", async (t) => {
  const { createFolder } = await import("../src/drive.ts");
  const session = { method: "cookie", cookie: "UID=123_A1; CID=test; SEID=test" } as const;
  const replies = [
    { state: false, cid: "23" }, { state: true }, { state: true, cid: "23", pid: "99" },
    { state: true, cid: "0" }, { state: true, cid: 9007199254740992 },
  ];
  const requests = t.mock.method(globalThis, "fetch", async () => {
    const result = replies.shift();
    if (!result) throw new Error("connection lost");
    return Response.json(result);
  });
  for (const name of ["  ", ".", "..", "a/b", "a\\b", "a\nb"]) {
    await assert.rejects(createFolder(session, "0", name), DriveError);
  }
  assert.equal(requests.mock.callCount(), 0);
  const count = replies.length + 1;
  for (let i = 0; i < count; i++) await assert.rejects(createFolder(session, "0", "test"), DriveError);
  assert.equal(requests.mock.callCount(), count);
});
