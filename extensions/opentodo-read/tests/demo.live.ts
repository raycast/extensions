// Runs the client against the public demo, which gives every visitor a sandbox: npm run test:demo
// The demo is ahead of the releases. To check a release, start an empty server of it, follow a source, and set
// READ_TEST_URL and READ_TEST_TOKEN. Never use your own server: the test changes and deletes articles and sources.
import { expect, it } from "vitest";
import { ApiClient, ApiError } from "../src/lib/http";
import { buildPath, listOperations, type OpenApi } from "../src/lib/openapi";
import { articleMarkdown, keptMarkdown, laterTime, statsMarkdown } from "../src/lib/format";
import { ReadApi, type Change } from "../src/lib/read";

/** The demo makes no API tokens, so the visitor's session cookie stands in for one. */
async function visitor(base: string, path: string): Promise<ApiClient> {
  const signIn = await fetch(base + path, {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!signIn.ok) throw new Error(`No demo sandbox: HTTP ${signIn.status} ${await signIn.text()}`);
  const cookie = signIn.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
  const fetchImpl = ((url: string, init: RequestInit) => {
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string>),
      Cookie: cookie,
      Origin: base,
    };
    delete headers.Authorization;
    return fetch(url, { ...init, headers });
  }) as unknown as typeof fetch;
  return new ApiClient({ baseUrl: base, token: "none", fetchImpl });
}

it("speaks the API of a real OpenTodo Read server", { timeout: 180_000 }, async () => {
  const { READ_TEST_URL, READ_TEST_TOKEN } = process.env;
  const http = READ_TEST_URL
    ? new ApiClient({ baseUrl: READ_TEST_URL, token: READ_TEST_TOKEN ?? "" })
    : await visitor("https://demo-read.open-todo.app", "/api/v1/demo");
  const api = new ReadApi(http, "en");
  const failures: string[] = [];
  const step = async <T>(name: string, action: () => Promise<T>): Promise<T | undefined> => {
    try {
      const result = await action();
      return result;
    } catch (error) {
      const code = error instanceof ApiError ? `${error.status} ${error.code}: ${error.message}` : String(error);
      // The demo switches some routes off, an empty server has no AI, and the
      // explorer calls below lack their input.
      const expected =
        /^(403 demo|\d+ (no_ai|ai_off|ai))\b/.test(code) || (name.startsWith("explorer") && /^40[049] /.test(code));
      if (expected) console.log("not available:", name, code);
      else failures.push(`${name}: ${code}`);
    }
  };

  const today = (await step("today", () => api.today()))!;
  expect(today.picks.length).toBeGreaterThan(0);
  const [first, second] = today.picks;
  for (const shelf of ["unread", "all", "later", "toread", "recent", "read", "new", "listening", "episodes"])
    await step(`show:${shelf}`, () => api.articles(`show:${shelf}`));
  for (const shelf of ["edition", "explore", "halfway"])
    await step(`show:${shelf}`, () => api.articles(`show:${shelf}`));
  const page = (await step("page 1", () => api.articles("show:all", "", undefined, 5)))!;
  const next = (await step("page 2", () => api.articles("show:all", "", page.next, 5)))!;
  expect(next.items[0].id).not.toBe(page.items[0].id);
  const sources = (await step("sources", () => api.sources()))!;
  const labels = (await step("labels", () => api.labels()))!;
  await step("folder", () => api.articles(`folder:${sources[0].folder}`, "the"));
  await step("source", () => api.articles(`source:${sources[0].id}`));
  if (labels[0]) await step("label", () => api.articles(`label:${labels[0].label}`));
  expect(articleMarkdown((await step("article", () => api.article(first.id)))!)).toContain("# ");
  await step("similar", () => api.similar(first.id));
  await step("summary", () => api.summary(second.id));
  await step("translate", () => api.translate(second.id));
  await step("ask", () => api.ask("What is new?"));

  // From the list, since asking for the article itself marks it as started.
  const now = async () => (await api.articles("show:all", "", undefined, 100)).items.find((a) => a.id === first.id)!;
  for (const change of [
    { do: "read" },
    { do: "new" },
    { do: "skip" },
    { do: "keep" },
    { do: "label", label: "Raycast / Test" },
    ...(["someday", "tomorrow", "weekend", "week"] as const).map((w) => ({ do: "later", until: laterTime(w) })),
  ] as Change[]) {
    const before = await now();
    const undo = await step(`change ${JSON.stringify(change)}`, () => api.change(before, change));
    const after = await now();
    if (change.do === "read") expect(after.read).toBe(true);
    if (change.do === "skip") expect(after.state).toBe("skipped");
    if (change.do === "keep") expect(after.kept).toBeTruthy();
    if (change.do === "label") expect(after.labels).toContain("Raycast / Test");
    if (change.do === "later") expect(after.later).toBeTruthy();
    if (undo) await step(`undo ${change.do}`, undo);
    const { state, later, labels, kept } = await now();
    expect([change.do, state, later, labels, kept]).toEqual([
      change.do,
      before.state,
      before.later,
      before.labels,
      before.kept,
    ]);
  }
  await step("feedback", () => api.feedback(second.id, true));
  await step("choose again", () => api.chooseAgain());

  const kept = (await step("keep", () => api.keep({ itemId: second.id, category: "Test" })))!;
  await step("change kept", () => api.changeKept(kept.id, { category: "Test/Two", note: "A note" }));
  const full = (await step("kept", () => api.kept(kept.id)))!;
  expect(keptMarkdown(full)).toContain("A note");
  // Some articles of the demo are only a link, so one word has to do.
  const words = />[^<]*?([A-Za-z]{4,})/.exec(full.content ?? "")?.[1] ?? "";
  const mark = await step("highlight", () => api.highlight(kept.id, words));
  await step("memory", () => api.memory("", "Test"));
  await step("categories", () => api.categories());
  await step("ask memory", () => api.askMemory("news"));
  if (mark) await step("remove highlight", () => api.removeMark(mark.mark.id));
  await step("forget", () => api.forget(kept.id));

  await step("rename", () => api.changeSource(sources[0].id, { name: "Renamed", folder: "Moved" }));
  await step("weigh", () => api.weighSource(sources[0].id, 1));
  await step("mark source read", async () => api.markSourceRead(sources[0].id, await api.newestId(sources[0].id)));
  await step("refresh", () => api.refresh(sources[0].id));
  await step("refresh all", () => api.refresh());
  await step("preview source", () => api.previewSource("https://xkcd.com/atom.xml"));
  await step("unfollow", () => api.unfollow(sources[0].id));
  await step("follow", () => api.follow({ url: sources[0].url, folder: "Fun" }));
  await step("save page", () => api.savePage("https://example.com/"));
  await step("full page", () => api.fullPage(second.id));

  await step("rules", () => api.rules());
  const muted = await step("mute", () => api.mute("raycasttest", "day"));
  await step("mutes", () => api.mutes());
  if (muted) await step("unmute", () => api.unmute(muted.mute.id));
  const watcher = await step("watch", () => api.watch("raycasttest", ""));
  await step("watchers", () => api.watchers());
  if (watcher) {
    await step("watched", () => api.articles(`watcher:${watcher.watcher.id}`));
    await step("seen", () => api.watcherSeen(watcher.watcher.id));
    await step("remove watcher", () => api.removeWatcher(watcher.watcher.id));
  }
  for (const period of ["7", "30", "365", "all"])
    expect(statsMarkdown((await step(`stats ${period}`, () => api.stats(period)))!)).toContain("Arrived");

  const description = await api.http.json<OpenApi>("/api/v1/openapi.json");
  const plain = listOperations(description).filter(
    (o) => o.method === "GET" && o.tokenAllowed && !o.parameters.some((p) => p.in === "path"),
  );
  for (const operation of plain) {
    if (operation.path.includes("/oidc/")) continue;
    await step(`explorer ${operation.id}`, () => api.http.raw(buildPath(operation, {})));
  }
  expect(failures).toEqual([]);
});
