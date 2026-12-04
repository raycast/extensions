import assert from "node:assert/strict";
import test from "node:test";
import {
  BearApi,
  browserUrl,
  imageMarkdown,
  statusOf,
} from "../src/bear-api.ts";
import { publicationFields } from "../src/publication.ts";
import { previewMarkdown } from "../src/preview-markdown.ts";

const endpoint = "https://bearblog.dev/example/api/v1/";
const api = new BearApi(endpoint, "test-key");
const draft = {
  uid: "stable-id",
  title: "An old post",
  url: "https://blog.example/old/?lang=en",
  publish: false,
  token: "preview+token",
  tags: ["writing"],
};
const content = "![Lake](/media/lake.webp)";

test("connects only to the Bear API URL supplied in preferences", () => {
  assert.doesNotThrow(() => new BearApi(endpoint.slice(0, -1), "key"));
  for (const url of [
    "https://bearblog.dev.example/api/v1/",
    "http://bearblog.dev/example/api/v1/",
    "https://example.com/",
  ]) {
    assert.throws(() => new BearApi(url, "key"), /API URL/);
  }
});

test("follows Bear pagination and fetches the body only for the selected post", async (t) => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push({ url, init });
    if (url.endsWith("/stable-id/"))
      return Response.json({ ...draft, content });
    if (url.includes("page=2"))
      return Response.json({ count: 21, posts: [draft], next_page: null });
    return Response.json({ count: 21, posts: [], next_page: 2 });
  });
  const first = await api.posts(1, "draft");
  assert.equal(requests.length, 1);
  const second = await api.posts(first.next_page, "draft");
  assert.equal(second.next_page, null);
  assert.equal("content" in second.posts[0], false);
  assert.equal((await api.post(second.posts[0].uid)).content, content);
  assert.deepEqual(
    requests.map(({ url }) => url),
    [
      endpoint + "post/?page=1&status=draft",
      endpoint + "post/?page=2&status=draft",
      endpoint + "post/stable-id/",
    ],
  );
  assert.ok(
    requests.every(
      ({ init }) => init.headers.Authorization === "Bearer test-key",
    ),
  );
});

test("reads image-only pages and keeps the returned media URL in image Markdown", async (t) => {
  const image = {
    id: 12,
    name: "Trip [day 1]",
    type: "image",
    created_at: "2026-12-03T01:00:00Z",
    url: "https://assets.example/a(1).webp",
    tags: ["travel"],
  };
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, endpoint + "media/?type=image&page=2");
    return Response.json({ count: 101, media: [image], next_page: null });
  });
  const result = await api.images(2);
  assert.equal(result.count, 101);
  assert.deepEqual(result.media, [image]);
  assert.equal(
    imageMarkdown(result.media[0]),
    "![Trip \\[day 1\\]](https://assets.example/a%281%29.webp)",
  );
});

test("creates a draft, skips an unchanged edit and patches just the changed content", async (t) => {
  const writes = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (init.method === "GET") return Response.json({ ...draft, content });
    writes.push([url, init.method, JSON.parse(init.body)]);
    return Response.json(draft);
  });
  const fields = { title: draft.title, tags: draft.tags, content };
  const saved = await api.createPost(fields);
  const original = { ...saved, content };
  await api.saveChanges(original, fields);
  await api.saveChanges(original, { ...fields, content: "Edited" });
  assert.deepEqual(writes, [
    [endpoint + "post/", "POST", { ...fields, publish: false }],
    [endpoint + "post/stable-id/", "PATCH", { content: "Edited" }],
  ]);
});

test("handles public, scheduled, and shareable draft links", () => {
  assert.equal(browserUrl(draft), draft.url + "&token=preview%2Btoken");
  assert.equal(browserUrl({ ...draft, token: undefined }), undefined);
  const published = {
    ...draft,
    publish: true,
    published_date: "2020-01-01T12:00:00Z",
  };
  assert.equal(browserUrl(published), draft.url);
  const scheduled = {
    ...published,
    token: undefined,
    published_date: "2999-01-01T00:00:00Z",
  };
  assert.equal(statusOf(scheduled), "scheduled");
  assert.equal(browserUrl(scheduled), draft.url);
});

test("resolves relative article images and reference links while preserving code examples", () => {
  const source =
    "![Lake](/lake.webp)\n\n[More](../more/)\n\n[photo]: <pic one.png>\n\n`![Code](local.png)`";
  assert.equal(
    previewMarkdown(source, draft.url),
    "![Lake](<https://blog.example/lake.webp>)\n\n[More](<https://blog.example/more/>)\n\n[photo]: <https://blog.example/old/pic%20one.png>\n\n`![Code](local.png)`",
  );
});

test("reports the server retry delay without silently retrying a write", async (t) => {
  const request = t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response("", { status: 429, headers: { "Retry-After": "30" } }),
  );
  await assert.rejects(
    api.createPost({ title: "Hello", content: "", tags: [] }),
    /30 seconds/,
  );
  assert.equal(request.mock.callCount(), 1);
});

test("includes pages in the default view and sends the chosen type or status to Bear", async (t) => {
  const queries = [];
  const page = {
    ...draft,
    slug: "about",
    is_page: true,
    discoverable: false,
    lang: "zh-CN",
  };
  t.mock.method(globalThis, "fetch", async (url) => {
    queries.push(new URL(url).search);
    return Response.json({ posts: [page], count: 1, next_page: null });
  });
  const result = await api.posts(1, "all");
  assert.equal(result.count, 1);
  assert.equal(result.posts[0].slug, "about");
  assert.equal(result.posts[0].is_page, true);
  for (const filter of ["posts", "pages", "scheduled"])
    await api.posts(1, filter);
  assert.deepEqual(queries, [
    "?page=1",
    "?page=1&is_page=false",
    "?page=1&is_page=true",
    "?page=1&status=scheduled",
  ]);
});

test("creates a scheduled page with metadata, then clears only edited metadata", async (t) => {
  const bodies = [];
  const fields = {
    title: "About",
    content: "Text",
    tags: [],
    slug: "about",
    is_page: true,
    discoverable: true,
    lang: "zh-CN",
    meta_description: "About the blog",
    canonical_url: "https://example.org/about",
    alias: "",
    class_name: "info",
    meta_image: "",
    ...publicationFields("scheduled", new Date("2999-01-01T00:00:00Z")),
  };
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (init.method === "GET") return Response.json({ ...draft, ...fields });
    bodies.push(JSON.parse(init.body));
    return Response.json({ ...draft, ...fields });
  });
  const saved = await api.createPost(fields);
  assert.equal(bodies[0].publish, true);
  assert.equal(bodies[0].is_page, true);
  assert.equal(bodies[0].discoverable, true);
  assert.equal(bodies[0].published_date, "2999-01-01T00:00:00.000Z");
  assert.equal(bodies[0].meta_description, fields.meta_description);
  assert.ok(!("alias" in bodies[0]));
  await api.saveChanges(
    { ...saved, content: fields.content },
    {
      ...fields,
      published_date: "2999-01-01T00:00:00Z",
      meta_description: "",
      discoverable: false,
    },
  );
  assert.deepEqual(bodies[1], { meta_description: "", discoverable: false });
});

test("scheduling requires a future date, and moving a scheduled post to now replaces its date", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  assert.ok(publicationFields("scheduled", null, undefined, now).error);
  assert.ok(publicationFields("scheduled", now, undefined, now).error);
  assert.ok(
    publicationFields("published", new Date("2999-01-01"), undefined, now)
      .error,
  );
  assert.deepEqual(publicationFields("published", null, undefined, now), {
    publish: true,
  });
  assert.deepEqual(
    publicationFields(
      "published",
      null,
      { ...draft, published_date: "2999-01-01T00:00:00Z" },
      now,
    ),
    { publish: true, published_date: now.toISOString() },
  );
  assert.deepEqual(publicationFields("draft", null, undefined, now), {
    publish: false,
  });
});

test("uploads one multipart image and uses Bear's returned media identity", async (t) => {
  const bytes = new Uint8Array([137, 80, 78, 71]);
  const file = new Blob([bytes], { type: "image/png" });
  const uploaded = {
    id: 5,
    name: "sample-2.webp",
    type: "image",
    url: "https://example.org/sample-2.webp",
    tags: [],
    created_at: "2026-12-03T06:00:00Z",
  };
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const request = new Request(url, init);
    requests.push(request);
    assert.equal(url, endpoint + "media/");
    assert.equal(request.method, "POST");
    assert.match(
      request.headers.get("content-type"),
      /^multipart\/form-data; boundary=/,
    );
    assert.equal(request.headers.get("authorization"), "Bearer test-key");
    const form = await request.formData();
    const image = form.get("file");
    assert.equal(image.type, "image/png");
    assert.equal(image.name, "sample.png");
    assert.deepEqual(new Uint8Array(await image.arrayBuffer()), bytes);
    assert.equal(form.get("raw"), requests.length === 1 ? null : "true");
    return Response.json(uploaded, { status: 201 });
  });
  assert.deepEqual(await api.uploadImage("sample.png", file, false), uploaded);
  await api.uploadImage("sample.png", file, true);
  await assert.rejects(
    api.uploadImage(
      "too-large.png",
      new Blob([new Uint8Array(10 * 1024 * 1024 + 1)]),
      false,
    ),
    /10 MB/,
  );
  assert.equal(requests.length, 2);
});

test("reviews overlapping edits, preserves separate dashboard changes, and supports cancel", async (t) => {
  const original = { ...draft, content: "Original", slug: "before" };
  let remote = { ...original, title: "Dashboard", content: "Web edit" };
  const writes = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (init.method === "PATCH") {
      writes.push(JSON.parse(init.body));
      Object.assign(remote, writes.at(-1));
    }
    return Response.json(remote);
  });
  const fields = { content: "Raycast edit", slug: "after" };
  for (const choice of [undefined, "bear", "mine"]) {
    remote = { ...original, title: "Dashboard", content: "Web edit" };
    writes.length = 0;
    const saved = await api.saveChanges(
      original,
      fields,
      async (keys, mine, web) => {
        assert.deepEqual(keys, ["content"]);
        assert.equal(mine.content, fields.content);
        assert.equal(web.content, "Web edit");
        return choice;
      },
    );
    if (!choice) {
      assert.equal(saved, undefined);
      assert.deepEqual(writes, []);
    } else {
      assert.deepEqual(writes, [
        choice === "mine" ? fields : { slug: "after" },
      ]);
      assert.equal(saved.title, "Dashboard");
    }
  }
});

test("does not overwrite a draft moved to scheduled while the local editor was open", async (t) => {
  const original = { ...draft, content, published_date: null };
  const remote = {
    ...original,
    publish: true,
    published_date: "2999-01-01T00:00:00Z",
  };
  const writes = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (init.method === "PATCH") writes.push(JSON.parse(init.body));
    return Response.json(remote);
  });
  await api.saveChanges(
    original,
    publicationFields(
      "published",
      null,
      original,
      new Date("2026-01-01T00:00:00Z"),
    ),
    async (keys) => {
      assert.deepEqual(keys.sort(), ["publish", "published_date"]);
      return "bear";
    },
  );
  assert.deepEqual(writes, []);
});

test("resolves Markdown punctuation escapes in local image and link paths", () => {
  assert.equal(
    previewMarkdown(
      String.raw`![Photo](img/my\_photo.png) [Read](my\-post/)`,
      "https://example.org/notes/",
    ),
    "![Photo](<https://example.org/notes/img/my_photo.png>) [Read](<https://example.org/notes/my-post/>)",
  );
});

test("deletes the selected resource and accepts an empty response", async (t) => {
  const paths = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    paths.push([url, init.method]);
    return new Response(null, { status: 204 });
  });
  await api.deletePost("demo");
  await api.deleteImage(4);
  assert.deepEqual(paths, [
    [endpoint + "post/demo/", "DELETE"],
    [endpoint + "media/4/", "DELETE"],
  ]);
});
