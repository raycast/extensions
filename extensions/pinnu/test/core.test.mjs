// Sign-in, calls and text handling, against an invented Pinnu. Run with: npm test

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  checklistLines,
  createApi,
  createAuth,
  listQuery,
  noteTitle,
  progress,
  safeMarkdown,
  SERVER,
} from "../src/lib/core.ts";

const ID = "7e57a000-0000-4000-8000-000000000001";
const REDIRECT = "raycast://oauth?package_name=Extension";

const json = (status, body) => new Response(JSON.stringify(body), { status });

/** Raycast and Pinnu in one: token storage, the browser step and the server's answers. */
function world({ tokens, client } = {}) {
  const state = { tokens, client, calls: [], authorized: 0, requests: 0, answer: null };
  state.host = {
    async fetch(url, init = {}) {
      assert.ok(url.startsWith(`${SERVER}/`), "tokens only go to Pinnu's own server");
      const path = url.slice(SERVER.length);
      state.calls.push({ path, ...init });
      const own = state.answer?.(path, init);
      if (own) return own;
      if (path === "/auth/v1/oauth/clients/register") return json(201, { client_id: "client-1" });
      if (path === "/auth/v1/oauth/token") {
        return json(200, { access_token: `access-${state.calls.length}`, refresh_token: "next", expires_in: 3600 });
      }
      if (path.startsWith("/rest/v1/notes") && init.method === "POST") return json(201, [{ id: ID }]);
      return json(200, []);
    },
    getTokens: async () => state.tokens,
    async setTokens(t) {
      state.tokens = { accessToken: t.access_token, refreshToken: t.refresh_token, isExpired: () => false };
    },
    async removeTokens() {
      state.tokens = undefined;
    },
    getClient: async () => state.client,
    async setClient(c) {
      state.client = c;
    },
    request: async (clientId) => ({
      url: clientId,
      redirectURI: REDIRECT,
      codeVerifier: `verifier-${++state.requests}`,
    }),
    async authorize() {
      state.authorized++;
      return "code-1";
    },
  };
  state.auth = createAuth(state.host);
  return state;
}

const signedIn = (extra = {}) => ({
  tokens: { accessToken: "old", refreshToken: "refresh-1", isExpired: () => false, ...extra },
  client: { clientId: "client-1", redirectUri: REDIRECT },
});

test("first run: register as a public client named Raycast, then exchange the code with the verifier", async () => {
  const w = world();
  await w.auth.accessToken();
  const [register, token] = w.calls;
  const registration = JSON.parse(register.body);
  assert.equal(registration.client_name, "Raycast");
  assert.equal(registration.token_endpoint_auth_method, "none");
  assert.deepEqual(registration.redirect_uris, [REDIRECT]);
  const form = new URLSearchParams(token.body);
  assert.equal(form.get("grant_type"), "authorization_code");
  assert.equal(form.get("code"), "code-1");
  assert.equal(form.get("code_verifier"), `verifier-${w.requests}`);
  assert.equal(form.get("client_secret"), null);
});

test("two calls at once sign in once", async () => {
  const w = world();
  await Promise.all([w.auth.accessToken(), w.auth.accessToken()]);
  assert.equal(w.authorized, 1);
});

test("an expired token is refreshed without the browser", async () => {
  const w = world(signedIn({ isExpired: () => true }));
  await w.auth.accessToken();
  assert.equal(new URLSearchParams(w.calls[0].body).get("refresh_token"), "refresh-1");
  assert.equal(w.authorized, 0);
  assert.equal(w.tokens.refreshToken, "next");
});

test("a removed connection signs in again, a server fault keeps the tokens", async () => {
  const removed = world(signedIn({ isExpired: () => true }));
  removed.answer = (path, init) => (String(init.body).includes("refresh_token") ? json(400, {}) : null);
  await removed.auth.accessToken();
  assert.equal(removed.authorized, 1);

  const down = world(signedIn({ isExpired: () => true }));
  down.answer = () => json(500, {});
  await assert.rejects(down.auth.accessToken());
  assert.equal(down.tokens.refreshToken, "refresh-1");
  assert.equal(down.authorized, 0);
});

test("cancelling the approval forgets the client, so the next try registers again", async () => {
  const w = world();
  w.host.authorize = async () => {
    throw new Error("cancelled");
  };
  await assert.rejects(createAuth(w.host).accessToken(), /cancelled/);
  assert.equal(w.client, undefined);
});

test("a refused token is refreshed and the call made again", async () => {
  const w = world(signedIn());
  w.answer = (path, init) => (init.headers?.authorization === "Bearer old" ? json(401, {}) : null);
  const api = createApi(w.auth, w.host.fetch);
  assert.deepEqual(await api.notes(), []);
  assert.equal(w.calls.filter((c) => c.path.startsWith("/rest/")).length, 2);
});

test("add note and add to checklist send Markdown in the body, never in the address", async () => {
  const w = world(signedIn());
  const api = createApi(w.auth, w.host.fetch);
  assert.equal(await api.addNote({ title: " Trip ", content: "Tent\nStove", checklist: true }), ID);
  assert.deepEqual(JSON.parse(w.calls[0].body), { title: "Trip", body: "- [ ] Tent\n- [ ] Stove" });
  assert.ok(!w.calls[0].path.includes("Trip"));
  w.calls.length = 0;
  await api.addToChecklist(ID, "Map");
  assert.equal(w.calls[0].path, "/rest/v1/rpc/append_to_note");
  assert.deepEqual(JSON.parse(w.calls[0].body), { p_note_id: ID, p_text: "- [ ] Map" });
  assert.equal(w.calls[1].path, "/rest/v1/rpc/touch_ai_client");
});

test("nothing is sent when there is nothing to add", async () => {
  const w = world(signedIn());
  const api = createApi(w.auth, w.host.fetch);
  await assert.rejects(api.addToChecklist(ID, "  "));
  await assert.rejects(api.addToChecklist("not-an-id", "x"));
  await assert.rejects(api.addNote({ title: " ", content: "", checklist: false }));
  assert.equal(w.calls.length, 0);
});

test("database errors get readable messages", async () => {
  const w = world(signedIn());
  w.answer = () => json(400, { message: "note_not_found" });
  await assert.rejects(createApi(w.auth, w.host.fetch).addToChecklist(ID, "x"), /was not found/);
});

test("the list query searches every word and can keep only checklists", () => {
  const query = new URLSearchParams(listQuery({ search: "Milk 5%", checklists: true }));
  assert.deepEqual(query.getAll("search_text"), ["ilike.%milk%", "ilike.%5\\%%"]);
  assert.equal(query.get("body"), "like.%- [_]%");
  assert.equal(query.get("trashed_at"), "is.null");
});

test("checklist lines, progress and titles", () => {
  assert.equal(checklistLines("Milk\n- [x] Eggs\n\n"), "- [ ] Milk\n- [x] Eggs");
  assert.deepEqual(progress("- [ ] a\n- [x] b\ntext [x]"), { done: 1, total: 2 });
  assert.equal(noteTitle({ title: "", body: "\n- [ ] Milk" }), "Milk");
  assert.equal(noteTitle({ title: "", body: "" }), "Untitled");
});

test("the detail view loads and runs nothing from a note", () => {
  const out = safeMarkdown(
    [
      "![pixel](https://tracker.example/p.png)",
      '<img src="https://tracker.example/q.png">',
      "[run](raycast://extensions/x) [ok](https://pinnu.app) [mail](mailto:a@b.example)",
      "<raycast://confetti>",
      "[ref]: file:///etc/passwd",
    ].join("\n"),
  );
  assert.doesNotMatch(out, /!\[/);
  assert.doesNotMatch(out, /<img|<raycast/);
  assert.doesNotMatch(out, /\]\(raycast:|\]: file:/);
  assert.match(out, /\[ok\]\(https:\/\/pinnu\.app\)/);
  assert.match(out, /\(mailto:a@b\.example\)/);
});

test("an app link stays text however its target is spelled", () => {
  const attacks = [
    "[a](raycast&#58;//extensions/x)",
    "[a](&#x72;aycast://x)",
    "[a](raycast&#x3A;//x)",
    "[a](raycast&colon;//x)",
    "[a](raycast\\://x)",
    "[a](\nraycast://x)",
    "[a](<raycast://x>)",
    "[a]( &#106;avascript:alert(1))",
    "[a](//host/x)",
    "[a]: raycast&#58;//x\n[a]",
    "[a]: &#x72;aycast://x\n[a]",
    "[a]: raycast\\://x\n[a]",
    "> [a]: raycast://x\n\n[a]",
    "- [a]:\n  raycast://x\n\n[a]",
    "[a\\]]: raycast://x",
    "[two\nlines]: raycast://x",
  ];
  for (const attack of attacks) {
    // Every "](" and "]:" is broken by the invisible character, so there is no link at all.
    assert.doesNotMatch(safeMarkdown(attack), /\][(:]/, JSON.stringify(attack));
  }
  for (const autolink of ["<raycast://x>", "<RayCast:x>", "\\<raycast://x>"]) {
    assert.doesNotMatch(safeMarkdown(autolink), /<[a-z]/i, autolink);
  }
});

test("web links, mail links, reference definitions and checklists are left as they are", () => {
  const body = [
    "[a](https://pinnu.app/a_(b)?q=1&amp;r=2) [b](HTTP://x.example) [c]( mailto:a@b.example )",
    "[ref]: https://pinnu.app",
    "- [ ] milk\n- [x] eggs\narr[0] = 1",
  ].join("\n");
  assert.equal(safeMarkdown(body), body);
});
