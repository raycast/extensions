// Run with: npx tsx src/google-flow.test.ts
//
// Drives the whole Meet flow (sign-in, insert, the 401 retry, the Meet-link poll, Reconnect's revoke)
// against a local stand-in for Google's API over real HTTP, with Node's real fetch.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
  GoogleCancelledError,
  GoogleCreateError,
  GoogleSignInError,
  insertMeetEvent,
  revokeAndForget,
  SCOPE,
  type SignIn,
} from "./google-flow";
import type { Failure } from "./google-event";

const tests: [string, () => Promise<void>][] = [];
const test = (name: string, fn: () => Promise<void>) => tests.push([name, fn]);

type Reply = { status: number; body?: unknown; headers?: Record<string, string> };
interface Seen {
  method: string;
  url: string;
  auth?: string;
  body: string;
}

/** A local stand-in for Google: answers each request with the next scripted reply, and records it. */
async function fakeGoogle(replies: Reply[]) {
  const seen: Seen[] = [];
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", auth: req.headers.authorization, body });
      const r = replies.shift() ?? { status: 500, body: { error: { code: 500, message: "no scripted reply" } } };
      res.writeHead(r.status, { "Content-Type": "application/json", ...(r.headers ?? {}) });
      res.end(typeof r.body === "string" ? r.body : JSON.stringify(r.body ?? {}));
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  return {
    api: `${base}/calendar/v3`,
    revokeUrl: `${base}/revoke`,
    seen,
    close: () => {
      srv.closeAllConnections();
      return new Promise((ok) => srv.close(ok));
    },
  };
}

/** A stand-in for Raycast's saved sign-in: hands out tokens in order and counts calls. */
function fakeSignIn(tokens: string[], scope: string | undefined = SCOPE, fail = false) {
  const calls = { authorize: 0, removeTokens: 0 };
  const signIn: SignIn = {
    authorize: async () => {
      calls.authorize++;
      if (fail) throw new Error("The user closed the sign-in");
      const t = tokens.shift();
      if (!t) throw new Error("no more tokens");
      return t;
    },
    grantedScope: async () => scope,
    removeTokens: async () => {
      calls.removeTokens++;
    },
  };
  return { signIn, calls };
}

function countingHooks(onBeforeSend?: () => void) {
  const n = { signingIn: 0, beforeSend: 0 };
  return {
    n,
    hooks: {
      signingIn: () => void n.signingIn++,
      beforeSend: () => {
        n.beforeSend++;
        onBeforeSend?.();
      },
    },
  };
}

const READY = {
  id: "evt1",
  htmlLink: "https://www.google.com/calendar/event?eid=EID",
  iCalUID: "evt1@google.com",
  hangoutLink: "https://meet.google.com/abc-defg-hij",
  conferenceData: { createRequest: { status: { statusCode: "success" } } },
};
const PENDING = {
  ...READY,
  hangoutLink: undefined,
  conferenceData: { createRequest: { status: { statusCode: "pending" } } },
};
// Google's error envelope, as in google-event.test.ts's real 401
const ERROR = (code: number, reason: string) => ({
  error: { code, message: reason, errors: [{ domain: "global", reason }] },
});
const BODY = { summary: "Standup", conferenceData: { createRequest: { requestId: "req-1" } } };
const CAL = "someone@example.com";
const opts = (g: { api: string; revokeUrl: string }) => ({
  api: g.api,
  revokeUrl: g.revokeUrl,
  pollDelayMs: 5,
  timeoutMs: 2000,
});
const failure = (kind: Failure["kind"]) => (e: unknown) => e instanceof GoogleCreateError && e.failure.kind === kind;

test("signs in, sends one insert with the token and no invitations, and returns the Meet link", async () => {
  const g = await fakeGoogle([{ status: 200, body: READY }]);
  const { signIn, calls } = fakeSignIn(["tok1"]);
  const { n, hooks } = countingHooks();
  try {
    const r = await insertMeetEvent(signIn, CAL, BODY, hooks, opts(g));
    assert.equal(r.meet, "ready");
    assert.equal(r.meetLink, "https://meet.google.com/abc-defg-hij");
    assert.equal(g.seen.length, 1);
    assert.equal(g.seen[0].method, "POST");
    assert.equal(
      g.seen[0].url,
      "/calendar/v3/calendars/someone%40example.com/events?conferenceDataVersion=1&sendUpdates=none",
    );
    assert.equal(g.seen[0].auth, "Bearer tok1");
    assert.deepEqual(JSON.parse(g.seen[0].body), BODY);
    assert.deepEqual(n, { signingIn: 1, beforeSend: 1 });
    assert.deepEqual(calls, { authorize: 1, removeTokens: 0 });
  } finally {
    await g.close();
  }
});

test("a calendar ID with # and @ stays one path segment", async () => {
  const g = await fakeGoogle([{ status: 200, body: READY }]);
  try {
    await insertMeetEvent(
      fakeSignIn(["tok1"]).signIn,
      "en.usa#holiday@group.v.calendar.google.com",
      BODY,
      countingHooks().hooks,
      opts(g),
    );
    assert.match(
      g.seen[0].url,
      /^\/calendar\/v3\/calendars\/en\.usa%23holiday%40group\.v\.calendar\.google\.com\/events\?/,
    );
  } finally {
    await g.close();
  }
});

test("401: forgets the token, signs in again and retries once, with the new token", async () => {
  const g = await fakeGoogle([
    { status: 401, body: ERROR(401, "authError") },
    { status: 200, body: READY },
  ]);
  const { signIn, calls } = fakeSignIn(["old", "new"]);
  const { n, hooks } = countingHooks();
  try {
    const r = await insertMeetEvent(signIn, CAL, BODY, hooks, opts(g));
    assert.equal(r.meet, "ready");
    assert.deepEqual(
      g.seen.map((s) => s.auth),
      ["Bearer old", "Bearer new"],
    );
    assert.deepEqual(calls, { authorize: 2, removeTokens: 1 });
    assert.deepEqual(n, { signingIn: 2, beforeSend: 2 });
  } finally {
    await g.close();
  }
});

test("401 twice: gives up after the one retry, as a sign-in failure", async () => {
  const g = await fakeGoogle([
    { status: 401, body: ERROR(401, "authError") },
    { status: 401, body: ERROR(401, "authError") },
  ]);
  try {
    await assert.rejects(
      insertMeetEvent(fakeSignIn(["a", "b"]).signIn, CAL, BODY, countingHooks().hooks, opts(g)),
      failure("auth"),
    );
    assert.equal(g.seen.length, 2);
  } finally {
    await g.close();
  }
});

test("a server error after sending: 'may exist', and no retry", async () => {
  const g = await fakeGoogle([{ status: 503, body: ERROR(503, "backendError") }]);
  const { signIn, calls } = fakeSignIn(["tok1"]);
  try {
    await assert.rejects(insertMeetEvent(signIn, CAL, BODY, countingHooks().hooks, opts(g)), failure("unknown"));
    assert.equal(g.seen.length, 1);
    assert.equal(calls.authorize, 1);
  } finally {
    await g.close();
  }
});

test("a pending Meet link: polls with the same token until it's ready", async () => {
  const g = await fakeGoogle([
    { status: 200, body: PENDING },
    { status: 200, body: PENDING },
    { status: 200, body: READY },
  ]);
  const { signIn, calls } = fakeSignIn(["tok1"]);
  try {
    const r = await insertMeetEvent(signIn, CAL, BODY, countingHooks().hooks, opts(g));
    assert.equal(r.meet, "ready");
    assert.equal(r.meetLink, "https://meet.google.com/abc-defg-hij");
    assert.deepEqual(
      g.seen.map((s) => `${s.method} ${s.url.split("?")[0]}`),
      [
        "POST /calendar/v3/calendars/someone%40example.com/events",
        "GET /calendar/v3/calendars/someone%40example.com/events/evt1",
        "GET /calendar/v3/calendars/someone%40example.com/events/evt1",
      ],
    );
    assert.ok(g.seen.every((s) => s.auth === "Bearer tok1"));
    assert.equal(calls.authorize, 1);
  } finally {
    await g.close();
  }
});

test("a failing poll returns the event as it is, without signing in again", async () => {
  const g = await fakeGoogle([
    { status: 200, body: PENDING },
    { status: 401, body: ERROR(401, "authError") },
  ]);
  const { signIn, calls } = fakeSignIn(["tok1", "never-used"]);
  try {
    const r = await insertMeetEvent(signIn, CAL, BODY, countingHooks().hooks, opts(g));
    assert.equal(r.meet, "pending");
    assert.equal(r.meetLink, undefined);
    assert.equal(r.event.id, "evt1");
    assert.deepEqual(calls, { authorize: 1, removeTokens: 0 });
  } finally {
    await g.close();
  }
});

test("stops polling after five checks", async () => {
  const g = await fakeGoogle(Array.from({ length: 7 }, () => ({ status: 200, body: PENDING })));
  try {
    const r = await insertMeetEvent(fakeSignIn(["tok1"]).signIn, CAL, BODY, countingHooks().hooks, opts(g));
    assert.equal(r.meet, "pending");
    assert.equal(g.seen.length, 6); // the insert and five checks
  } finally {
    await g.close();
  }
});

test("calendar access left unchecked: forgets the token and sends nothing", async () => {
  const g = await fakeGoogle([]);
  const { signIn, calls } = fakeSignIn(["tok1"], "openid https://www.googleapis.com/auth/userinfo.email");
  try {
    await assert.rejects(insertMeetEvent(signIn, CAL, BODY, countingHooks().hooks, opts(g)), failure("scope"));
    assert.equal(calls.removeTokens, 1);
    assert.equal(g.seen.length, 0);
  } finally {
    await g.close();
  }
});

test("no scope on record: goes ahead", async () => {
  const g = await fakeGoogle([{ status: 200, body: READY }]);
  try {
    const r = await insertMeetEvent(fakeSignIn(["tok1"], undefined).signIn, CAL, BODY, countingHooks().hooks, opts(g));
    assert.equal(r.meet, "ready");
  } finally {
    await g.close();
  }
});

test("a failed sign-in sends nothing", async () => {
  const g = await fakeGoogle([]);
  try {
    await assert.rejects(
      insertMeetEvent(fakeSignIn([], SCOPE, true).signIn, CAL, BODY, countingHooks().hooks, opts(g)),
      (e) => e instanceof GoogleSignInError && /closed the sign-in/.test(e.message),
    );
    assert.equal(g.seen.length, 0);
  } finally {
    await g.close();
  }
});

test("a token with a control character is refused before fetch could quote it in an error", async () => {
  const g = await fakeGoogle([]);
  try {
    await assert.rejects(
      insertMeetEvent(fakeSignIn(["ya29.bad\ntoken"]).signIn, CAL, BODY, countingHooks().hooks, opts(g)),
      (e) => e instanceof GoogleSignInError && !e.message.includes("ya29"),
    );
    assert.equal(g.seen.length, 0);
  } finally {
    await g.close();
  }
});

test("Cancel before sending: nothing is sent", async () => {
  const g = await fakeGoogle([{ status: 200, body: READY }]);
  const { hooks } = countingHooks(() => {
    throw new GoogleCancelledError();
  });
  try {
    await assert.rejects(insertMeetEvent(fakeSignIn(["tok1"]).signIn, CAL, BODY, hooks, opts(g)), GoogleCancelledError);
    assert.equal(g.seen.length, 0);
  } finally {
    await g.close();
  }
});

test("a redirect isn't followed: 'may exist'", async () => {
  const g = await fakeGoogle([{ status: 307, headers: { Location: "/elsewhere" } }]);
  try {
    await assert.rejects(
      insertMeetEvent(fakeSignIn(["tok1"]).signIn, CAL, BODY, countingHooks().hooks, opts(g)),
      failure("unknown"),
    );
    assert.equal(g.seen.length, 1); // /elsewhere was never requested
  } finally {
    await g.close();
  }
});

test("a 2xx reply that can't be read: created, reply lost", async () => {
  const g = await fakeGoogle([{ status: 200, body: "{not json" }]);
  try {
    await assert.rejects(
      insertMeetEvent(fakeSignIn(["tok1"]).signIn, CAL, BODY, countingHooks().hooks, opts(g)),
      failure("created-unread"),
    );
  } finally {
    await g.close();
  }
});

test("Reconnect revokes the token at Google, then forgets it", async () => {
  const g = await fakeGoogle([{ status: 200 }]);
  let removed = 0;
  try {
    await revokeAndForget("refresh-1", async () => void removed++, opts(g));
    assert.equal(g.seen.length, 1);
    assert.equal(g.seen[0].method, "POST");
    assert.equal(g.seen[0].url, "/revoke");
    assert.equal(g.seen[0].body, "token=refresh-1");
    assert.equal(removed, 1);
  } finally {
    await g.close();
  }
});

test("Reconnect still forgets the token when Google can't be reached", async () => {
  let removed = 0;
  await revokeAndForget("refresh-1", async () => void removed++, {
    revokeUrl: "http://127.0.0.1:9/revoke",
    timeoutMs: 2000,
  });
  assert.equal(removed, 1);
});

test("Reconnect with no saved token only forgets", async () => {
  const g = await fakeGoogle([]);
  let removed = 0;
  try {
    await revokeAndForget(undefined, async () => void removed++, opts(g));
    assert.equal(g.seen.length, 0);
    assert.equal(removed, 1);
  } finally {
    await g.close();
  }
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log("ok  ", name);
    } catch (e) {
      failed++;
      console.log("FAIL", name, "\n     ", (e as Error).message.split("\n")[0]);
    }
  }
  process.exit(failed ? 1 : 0);
})();
