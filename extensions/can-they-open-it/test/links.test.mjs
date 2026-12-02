import assert from "node:assert/strict";
import test from "node:test";
import {
  appendRichClipboardLinks,
  checkLink,
  extractLinks,
  insertedRange,
  MAX_LINKS,
  planLinkCheck,
  restoreRichPaste,
} from "../src/links.ts";
import { notionTarget } from "../src/notion.ts";

const documentId = "SampleDocumentIdForOfflineTests";
const googleDoc = `https://docs.google.com/document/d/${documentId}/edit`;
const notionPage = "https://example.notion.site/Agenda-a0123456789012345678901234567890";
const figma = "https://www.figma.com/proto/ExampleFigmaFile/Demo?node-id=5-3";
const html = (source, status = 200) => new Response(source, { status, headers: { "Content-Type": "text/html" } });
const link = (url) => extractLinks(url)[0];

test("reads links in order, honors Markdown labels and preserves sharing parameters", () => {
  const drive = "https://drive.google.com/file/d/SomeDriveFile/dummy";
  const links = extractLinks(
    `[Launch notes](${googleDoc}?resourcekey=0-example#heading=h.one). ${figma}, ${drive}\n${figma}`,
  );
  assert.equal(links.length, 3);
  assert.deepEqual(
    links.map(({ label, provider }) => [label, provider]),
    [
      ["Launch notes", "Google"],
      ["Figma prototype", "Figma"],
      ["drive.google.com", "Other"],
    ],
  );
  assert.equal(links[0].url, `${googleDoc}?resourcekey=0-example#heading=h.one`);
  assert.equal(links[1].url, figma);
});

test("returns an extra distinct link so oversized batches can be rejected", () => {
  const draft = Array.from({ length: MAX_LINKS + 5 }, (_, i) => `https://example.com/${i}`).join("\n");
  assert.equal(extractLinks(draft).length, MAX_LINKS + 1);
});

test("reads exact HTTP links from rich clipboard HTML and contains oversized input", () => {
  const original = `Workshop link ${googleDoc}`;
  const rich = `<a href="${googleDoc}">Workshop</a>
    <a title="A label containing href='https://example.net/'" href='https://example.org/resource?one=1&amp;two=2!'>Resource</a>
    <a href="mailto:team@example.org">Email</a>`;
  const draft = appendRichClipboardLinks(original, rich);
  assert.deepEqual(
    extractLinks(draft).map(({ url }) => url),
    [googleDoc, "https://example.org/resource?one=1&two=2!"],
  );
  assert.equal(appendRichClipboardLinks(original, rich.repeat(2_000)), original);
});

test("recovers named hyperlinks only from the clipboard item that was inserted", () => {
  const before = "Hi, friends!";
  const after = "Hi, review the session schedule. friends!";
  const clipboard = {
    text: "review the session schedule.",
    html: `<p>review the <a href="${googleDoc}">session <b>schedule</b></a>.</p>`,
  };
  const range = insertedRange(before, after);
  const restored = restoreRichPaste(after, range, clipboard);
  assert.deepEqual(
    extractLinks(restored).map(({ label, url }) => [label, url]),
    [["session schedule", googleDoc]],
  );
  assert.equal(restoreRichPaste(after, range, { ...clipboard, text: "stale clipboard contents" }), after);
  assert.equal(restoreRichPaste(after, range, { html: clipboard.html }), restored);
});

test("plans ready links and setup gaps before making any provider requests", () => {
  assert.equal(planLinkCheck(link(googleDoc)).provider, "Google");
  const setup = planLinkCheck(link(notionPage));
  assert.equal(setup.result.setup, "Notion");
  assert.equal(planLinkCheck(link(notionPage), { notionToken: "sample" }).provider, "Notion");
  assert.equal(planLinkCheck(link(figma), { figmaToken: "sample" }).result.status, "unknown");
  assert.match(planLinkCheck(link("https://example.org/")).result.detail, /isn’t supported/);
});

test("does not accept Notion paths outside its supported format", () => {
  const path = `https://example.notion.site/${"section".repeat(350)}/unsupported+`;
  assert.equal(notionTarget(new URL(path)), undefined);
  assert.equal(extractLinks(path)[0].provider, "Other");
});

test("checks Google page evidence, redirects and unverified responses conservatively", async (t) => {
  const responses = [
    html(
      `<head><title>Launch notes - Google Docs</title><meta property="og:title" content="Launch notes"><meta content="${googleDoc}" property="og:url"></head>`,
    ),
    new Response(null, { status: 302, headers: { Location: "https://accounts.google.com/v3/signin/identifier" } }),
    html("<title>Sign in - Google Accounts</title>"),
    html("<title>You need access</title>", 403),
    html("<title>Page not found</title>", 404),
    html("<title>Connection forbidden</title>", 403),
    new Response(null, { status: 302, headers: { Location: "https://example.com/redirect" } }),
  ];
  const fetchMock = t.mock.method(globalThis, "fetch", (_, options) => {
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers.Cookie, undefined);
    assert.equal(options.headers.Authorization, undefined);
    return Promise.resolve(responses.shift());
  });
  const expected = [
    { status: "open" },
    { status: "access", reason: "sign-in" },
    { status: "access", reason: "sign-in" },
    { status: "access" },
    { status: "unknown" },
    { status: "unknown" },
    { status: "unknown" },
  ];
  for (const verdict of expected) {
    const result = await checkLink(link(googleDoc));
    assert.equal(result.status, verdict.status);
    assert.equal(result.reason, verdict.reason);
  }
  assert.equal(fetchMock.mock.callCount(), expected.length);
});

test("keeps the sharing key and omits other Google URL parameters on each request", async (t) => {
  const canonical = googleDoc.replace("/edit", "/view");
  const responses = [
    new Response(null, {
      status: 302,
      headers: { Location: `${canonical}?resourcekey=0-redirect&usp=drive&authuser=1` },
    }),
    html("<title>You need access</title>", 403),
  ];
  const calls = [];
  t.mock.method(globalThis, "fetch", (url, options) => {
    calls.push(url.href);
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "manual");
    return Promise.resolve(responses.shift());
  });
  const original = `${googleDoc}?usp=sharing&resourcekey=0-original&authuser=1#heading=h.demo`;
  const normalized = `${googleDoc}?resourcekey=0-original`;
  const result = await checkLink(link(original));
  assert.equal(result.status, "access");
  assert.equal(result.link.url, original);
  assert.deepEqual(calls, [normalized, `${canonical}?resourcekey=0-redirect`]);

  const invalid = link(`${googleDoc}?resourcekey=0-one&resourcekey=0-two`);
  assert.equal((await checkLink(invalid)).status, "unknown");
  assert.equal(calls.length, 2);
});

test("does not follow a Google redirect to a different resource", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", () =>
    Promise.resolve(
      new Response(null, {
        status: 302,
        headers: { Location: googleDoc.replace("/document/", "/spreadsheets/") },
      }),
    ),
  );
  assert.equal((await checkLink(link(googleDoc))).status, "unknown");
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("canceling queued Google checks does not delay the next check", { timeout: 4000 }, async (t) => {
  const folder = link("https://drive.google.com/drive/folders/ExampleDriveFolder");
  const fetchMock = t.mock.method(globalThis, "fetch", () =>
    Promise.resolve(html("<title>You need access</title>", 403)),
  );
  assert.equal((await checkLink(folder)).status, "access");

  const controller = new AbortController();
  const canceled = Array.from({ length: 16 }, () => checkLink(folder, controller.signal));
  controller.abort();
  await Promise.all(canceled);
  assert.equal((await checkLink(folder)).status, "access");
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("recognizes standard Notion links and published Notion Site pages only", () => {
  assert.deepEqual(notionTarget(new URL(notionPage)), { pageId: "a0123456789012345678901234567890" });
  assert.deepEqual(notionTarget(new URL("https://example.notion.site/")), { pageId: undefined });
  assert.deepEqual(notionTarget(new URL("https://example.notion.site/getting-started")), { pageId: undefined });
  assert.equal(notionTarget(new URL("https://app.notion.com/login")), undefined);
  assert.equal(notionTarget(new URL("https://example.notion.site/api/v3/login")), undefined);
  assert.equal(notionTarget(new URL(notionPage.replace(".notion.site", ".notion.site.example.net"))), undefined);
});

test("Notion uses the documented API and only reports a matching published page", async (t) => {
  const page = {
    object: "page",
    id: "a0123456-7890-1234-5678-901234567890",
    public_url: notionPage,
    in_trash: false,
  };
  const responses = [
    Response.json(page),
    Response.json({ ...page, public_url: null }),
    Response.json({ ...page, in_trash: true }),
    Response.json({ ...page, id: "c38abeb47f8e420a94ade9ac053d90fd" }),
    new Response(null, { status: 404 }),
    new Response(null, { status: 401 }),
  ];
  const fetchMock = t.mock.method(globalThis, "fetch", (url, options) => {
    assert.equal(url, "https://api.notion.com/v1/pages/a0123456-7890-1234-5678-901234567890");
    assert.equal(options.headers.Authorization, "Bearer sample-notion-key");
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    return Promise.resolve(responses.shift());
  });
  const input = link(notionPage);
  assert.equal((await checkLink(input)).setup, "Notion");
  assert.equal(fetchMock.mock.callCount(), 0);
  const credentials = { notionToken: "sample-notion-key" };
  const result = await checkLink(input, undefined, credentials);
  assert.equal(result.status, "open");
  assert.equal(result.source, "sharing");
  assert.equal(result.publicUrl, notionPage);
  for (const reason of [
    "didn’t show a public web address",
    "still available",
    "still available",
    "can’t read this page",
    "rejected the token",
  ]) {
    const result = await checkLink(input, undefined, credentials);
    assert.equal(result.status, "unknown");
    assert.ok(result.detail.includes(reason));
  }
});

test("does not request unknown hosts, unsupported actions, or insecure links", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected network request"));
  const unverified = [
    "https://docs.google.com.example.org/document/d/SampleDocumentId/edit",
    "https://docs.google.com:8443/document/d/SampleDocumentId/edit",
    googleDoc.replace("/edit", "/copy"),
    googleDoc.replace("https:", "http:"),
    "https://drive.google.com/open?id=ExampleDriveDoc12345",
  ];
  for (const url of unverified) assert.equal((await checkLink(link(url))).status, "unknown");
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("Figma checks documented file metadata and does not infer prototype access", async (t) => {
  const file = "https://www.figma.com/design/ExampleFigmaFile/Demo";
  const responses = [
    Response.json({ file: { link_access: "view" } }),
    Response.json({ file: { link_access: "org_view" } }),
    Response.json({ file: { link_access: "inherit" } }),
    new Response(null, { status: 403 }),
  ];
  const fetchMock = t.mock.method(globalThis, "fetch", (url, options) => {
    assert.equal(url, "https://api.figma.com/v1/files/ExampleFigmaFile/meta");
    assert.equal(options.headers["X-Figma-Token"], "sample-figma-key");
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    return Promise.resolve(responses.shift());
  });
  const credentials = { figmaToken: "sample-figma-key" };
  assert.equal((await checkLink(link(figma), undefined, credentials)).status, "unknown");
  assert.equal((await checkLink(link(file))).setup, "Figma");
  assert.equal(fetchMock.mock.callCount(), 0);
  const publicFile = await checkLink(link(file), undefined, credentials);
  assert.equal(publicFile.status, "open");
  assert.equal(publicFile.source, "sharing");
  assert.equal((await checkLink(link(file), undefined, credentials)).status, "access");
  assert.equal((await checkLink(link(file), undefined, credentials)).status, "unknown");
  assert.equal((await checkLink(link(file), undefined, credentials)).setup, "Figma");
});
