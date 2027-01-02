import assert from "node:assert/strict";
import { test } from "node:test";
import { readDevin } from "../src/devin.ts";

test("Devin keeps old approvals, extracts agent updates and opens the correct session", async (t) => {
  const now = Date.now() / 1000;
  const old = now - 10 * 86_400;
  const session = (id, status_detail, updated_at = now, extra = {}) => ({
    session_id: id,
    status: "running",
    status_detail,
    updated_at,
    url: "https://app.devin.ai/sessions/" + id,
    ...extra,
  });
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.origin, "https://api.devin.ai");
    assert.equal(options.redirect, "error");
    if (options.headers.Authorization === "Bearer fixture-denied") {
      return new Response("", { status: 403 });
    }
    assert.equal(options.headers.Authorization, "Bearer fixture-key");
    if (url.pathname === "/v3/self") {
      return Response.json({ org_id: "org-fixture" });
    }
    if (url.pathname.endsWith("/messages")) {
      if (url.pathname.includes("/devin-question/")) {
        return Response.json({
          items: [
            {
              source: "devin",
              message: "Done. Which branch should I target?",
              created_at: now - 1,
            },
          ],
        });
      }
      return Response.json({
        items: [
          {
            source: "devin",
            message: "Yes. I updated the cache implementation.",
            created_at: now - 1,
          },
          {
            source: "user",
            message: "A private user prompt to exclude from the update.",
            created_at: now,
          },
        ],
      });
    }
    assert.equal(url.pathname, "/v3/organizations/org-fixture/sessions");
    assert.equal(url.searchParams.get("user_ids"), "user-fixture");
    assert.equal(url.searchParams.get("is_archived"), "false");
    if (url.searchParams.get("after") === "page-two") {
      return Response.json({
        items: [
          session("devin-old-approval", "waiting_for_approval", old),
          session("devin-old-done", "finished", old),
        ],
      });
    }
    return Response.json({
      end_cursor: "page-two",
      has_next_page: true,
      items: [
        session("devin-question", "waiting_for_user"),
        session("devin-work", "working"),
        session("devin-done", "finished", now, {
          url: "https://example.com/elsewhere",
          structured_output: { summary: "The tests passed after the fix." },
        }),
      ],
    });
  });

  assert.deepEqual(await readDevin({}), { sessions: [] });
  assert.equal(fetch.mock.callCount(), 0);
  const preferences = {
    devinApiKey: "fixture-key",
    devinUserId: "user-fixture",
  };
  const result = await readDevin(preferences);
  assert.equal(result.warning, undefined);
  const rows = Object.fromEntries(
    result.sessions.map((row) => [row.sessionId, row]),
  );
  assert.equal(Object.keys(rows).length, 4);
  assert.equal(rows["devin-old-approval"].attentionKind, "approval");
  assert.equal(rows["devin-old-approval"].attentionDetail, undefined);
  assert.equal(rows["devin-question"].attentionKind, "question");
  assert.equal(
    rows["devin-question"].attentionDetail,
    "Which branch should I target?",
  );
  assert.equal(rows["devin-work"].status, "working");
  assert.equal(
    rows["devin-work"].latestResponse,
    "Yes. I updated the cache implementation.",
  );
  assert.equal(
    rows["devin-work"].summary,
    "I updated the cache implementation.",
  );
  assert.equal(rows["devin-work"].lastWorkAt, now - 1);
  assert.equal(rows["devin-done"].status, "completed");
  assert.equal(rows["devin-done"].summary, "The tests passed after the fix.");
  assert.equal(
    rows["devin-done"].openUrl,
    "https://app.devin.ai/sessions/devin-done",
  );

  const requestCount = fetch.mock.callCount();
  await readDevin(preferences);
  assert.equal(fetch.mock.callCount(), requestCount);
  const denied = await readDevin({ devinApiKey: "fixture-denied" });
  assert.match(denied.warning, /ViewOrgSessions/);
  assert.deepEqual(denied.sessions, []);
});
