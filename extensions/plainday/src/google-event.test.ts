// Run with: npx tsx src/google-event.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  failureText,
  fetchFailure,
  googleCalendarDayUrl,
  googleCalendarId,
  httpFailure,
  loginHint,
  mayExist,
  meetEventBody,
  meetState,
  validClientId,
  withAuthUser,
  type Failure,
  type GoogleEvent,
} from "./google-event";

const tests: [string, () => void | Promise<void>][] = [];
const test = (name: string, fn: () => void | Promise<void>) => tests.push([name, fn]);

/* googleCalendarId: all IDs here are invented */

test("primary calendar: the account's address", () => {
  assert.equal(googleCalendarId("/caldav/v2/someone%40example.com/events/"), "someone@example.com");
});
test("group calendar", () => {
  assert.equal(
    googleCalendarId("/caldav/v2/abc123def456%40group.calendar.google.com/events/"),
    "abc123def456@group.calendar.google.com",
  );
});
test("holiday calendar: '#' decoded", () => {
  assert.equal(
    googleCalendarId("/caldav/v2/en.usa%23holiday%40group.v.calendar.google.com/events/"),
    "en.usa#holiday@group.v.calendar.google.com",
  );
});
test("no trailing slash", () => {
  assert.equal(googleCalendarId("/caldav/v2/someone%40example.com/events"), "someone@example.com");
});
test("iCloud and other CalDAV paths aren't Google", () => {
  assert.equal(googleCalendarId("/1234567890/calendars/home/"), undefined);
  assert.equal(googleCalendarId("/caldav/v2/someone%40example.com/"), undefined);
  assert.equal(googleCalendarId(""), undefined);
  assert.equal(googleCalendarId(undefined), undefined);
});
test("aliases and path segments are refused: primary, .., %2E%2E, an encoded slash", () => {
  assert.equal(googleCalendarId("/caldav/v2/primary/events/"), undefined);
  assert.equal(googleCalendarId("/caldav/v2/../events/"), undefined);
  assert.equal(googleCalendarId("/caldav/v2/%2E%2E/events/"), undefined);
  assert.equal(googleCalendarId("/caldav/v2/a%2F..%40x/events/"), undefined);
});
test("a malformed escape is refused, not thrown", () => {
  assert.equal(googleCalendarId("/caldav/v2/bad%E0%A4%A/events/"), undefined);
});

/* meetEventBody */

const base = { title: "Standup", location: "Room 4", timeZone: "America/Los_Angeles", requestId: "req-1" };

test("timed: UTC instants plus the local zone, and a Meet request", () => {
  const start = new Date(2026, 9, 6, 9, 30);
  const end = new Date(2026, 9, 6, 9, 45);
  const b = meetEventBody({ ...base, start, end, allDay: false });
  assert.deepEqual(b.start, { dateTime: start.toISOString(), timeZone: "America/Los_Angeles" });
  assert.deepEqual(b.end, { dateTime: end.toISOString(), timeZone: "America/Los_Angeles" });
  assert.equal(b.summary, "Standup");
  assert.equal(b.location, "Room 4");
  assert.deepEqual(b.conferenceData, {
    createRequest: { requestId: "req-1", conferenceSolutionKey: { type: "hangoutsMeet" } },
  });
  assert.equal("attendees" in b, false);
});
test("all-day, one day: the end date is the next day (Google's end is exclusive)", () => {
  const d = new Date(2026, 9, 5);
  const b = meetEventBody({ ...base, start: d, end: d, allDay: true });
  assert.deepEqual(b.start, { date: "2026-10-05" });
  assert.deepEqual(b.end, { date: "2026-10-06" });
});
test("all-day across a month end: Oct 30 – Nov 1 ends Nov 2", () => {
  const b = meetEventBody({ ...base, start: new Date(2026, 9, 30), end: new Date(2026, 10, 1), allDay: true });
  assert.deepEqual(b.start, { date: "2026-10-30" });
  assert.deepEqual(b.end, { date: "2026-11-02" });
});
test("no location: the field is left out", () => {
  const d = new Date(2026, 9, 5);
  const b = meetEventBody({ ...base, location: undefined, start: d, end: d, allDay: true });
  assert.equal("location" in b, false);
});

/* meetState */

const ev = (extra: Partial<GoogleEvent>): GoogleEvent => ({
  id: "evt1",
  htmlLink: "https://www.google.com/calendar/event?eid=EID",
  iCalUID: "evt1@google.com",
  ...extra,
});

test("hangoutLink → ready", () => {
  assert.deepEqual(
    meetState(
      ev({
        hangoutLink: "https://meet.google.com/abc-defg-hij",
        conferenceData: { createRequest: { status: { statusCode: "success" } } },
      }),
    ),
    { status: "ready", link: "https://meet.google.com/abc-defg-hij" },
  );
});
test("link only in entryPoints → ready", () => {
  assert.deepEqual(
    meetState(
      ev({
        conferenceData: { entryPoints: [{ entryPointType: "video", uri: "https://meet.google.com/abc-defg-hij" }] },
      }),
    ),
    { status: "ready", link: "https://meet.google.com/abc-defg-hij" },
  );
});
test("pending → pending", () => {
  assert.deepEqual(meetState(ev({ conferenceData: { createRequest: { status: { statusCode: "pending" } } } })), {
    status: "pending",
  });
});
test("failure status → failed", () => {
  assert.deepEqual(meetState(ev({ conferenceData: { createRequest: { status: { statusCode: "failure" } } } })), {
    status: "failed",
  });
});
test("no conferenceData at all → failed", () => {
  assert.deepEqual(meetState(ev({})), { status: "failed" });
});

/* httpFailure. REAL_401 is Google's actual reply to an invalid token, captured 2026-09-26. */

const REAL_401 = `{
  "error": {
    "code": 401,
    "message": "Request had invalid authentication credentials. Expected OAuth 2 access token, login cookie or other valid authentication credential. See https://developers.google.com/identity/sign-in/web/devconsole-project.",
    "errors": [
      {
        "message": "Invalid Credentials",
        "domain": "global",
        "reason": "authError",
        "location": "Authorization",
        "locationType": "header"
      }
    ],
    "status": "UNAUTHENTICATED"
  }
}`;
// Same envelope as REAL_401, with the reasons Google documents for these cases.
const envelope = (code: number, reason: string, message: string) =>
  JSON.stringify({ error: { code, message, errors: [{ domain: "global", reason, message }] } });

test("401 (real body) → auth", () => {
  assert.deepEqual(httpFailure(401, REAL_401), { kind: "auth" });
});
test("403 insufficientPermissions (calendar access left unchecked) → scope", () => {
  assert.deepEqual(
    httpFailure(403, envelope(403, "insufficientPermissions", "Request had insufficient authentication scopes.")),
    { kind: "scope" },
  );
});
test("404 → no-access", () => {
  assert.equal(httpFailure(404, envelope(404, "notFound", "Not Found")).kind, "no-access");
});
test("403 requiredAccessLevel → no-access", () => {
  assert.equal(
    httpFailure(403, envelope(403, "requiredAccessLevel", "You need to have writer access to this calendar.")).kind,
    "no-access",
  );
});
test("403 rate limit → rejected, not an access problem", () => {
  assert.equal(httpFailure(403, envelope(403, "rateLimitExceeded", "Rate Limit Exceeded")).kind, "rejected");
});
test("400 → rejected, with Google's message", () => {
  assert.deepEqual(httpFailure(400, envelope(400, "invalid", "Invalid conference type value.")), {
    kind: "rejected",
    detail: "Invalid conference type value.",
  });
});
test("5xx and 3xx (redirects aren't followed) → unknown: the event may exist", () => {
  assert.equal(httpFailure(500, envelope(500, "backendError", "Backend Error")).kind, "unknown");
  assert.equal(httpFailure(503, "<html>Service Unavailable</html>").kind, "unknown");
  assert.equal(httpFailure(307, "").kind, "unknown");
});
test("a non-JSON error body is still classified by status", () => {
  assert.deepEqual(httpFailure(429, "Too Many Requests"), { kind: "rejected", detail: "Too Many Requests" });
});

/* fetchFailure, against real errors from Node 22's fetch (their shapes differ case by case) */

async function realError(url: string, init?: Parameters<typeof fetch>[1]): Promise<unknown> {
  try {
    await fetch(url, init);
  } catch (e) {
    return e;
  }
  throw new Error(`expected fetch ${url} to fail`);
}
const listen = (srv: Server) =>
  new Promise<number>((resolve) => srv.listen(0, "127.0.0.1", () => resolve((srv.address() as AddressInfo).port)));
async function closedPort(): Promise<number> {
  const srv = createServer();
  const port = await listen(srv);
  await new Promise((r) => srv.close(r));
  return port;
}

test("refused connection, IPv4 only (real: cause.code ECONNREFUSED) → not-sent", async () => {
  const f = fetchFailure(await realError(`http://127.0.0.1:${await closedPort()}/`));
  assert.equal(f.kind, "not-sent");
  assert.notEqual("detail" in f && f.detail, "");
});
test("refused connection, dual stack (real: AggregateError with an empty message) → not-sent, with a reason", async () => {
  const f = fetchFailure(await realError(`http://localhost:${await closedPort()}/`));
  assert.equal(f.kind, "not-sent");
  assert.ok("detail" in f && f.detail.length > 0);
});
test("unknown host (real: ENOTFOUND) → not-sent", async () => {
  assert.equal(fetchFailure(await realError("https://calnav-test.invalid/")).kind, "not-sent");
});
test("connection dropped after the request was sent (real: UND_ERR_SOCKET) → unknown", async () => {
  const srv = createServer((req) => req.socket.destroy());
  const port = await listen(srv);
  try {
    const err = await realError(`http://127.0.0.1:${port}/`, { method: "POST", body: "{}" });
    assert.equal(fetchFailure(err).kind, "unknown");
  } finally {
    srv.close();
  }
});
test("timeout after sending (real: TimeoutError) → unknown", async () => {
  const srv = createServer(() => undefined); // accepts and never answers
  const port = await listen(srv);
  try {
    const err = await realError(`http://127.0.0.1:${port}/`, {
      method: "POST",
      body: "{}",
      signal: AbortSignal.timeout(200),
    });
    assert.equal(fetchFailure(err).kind, "unknown");
  } finally {
    srv.closeAllConnections();
    srv.close();
  }
});
test("a token inside an error message is redacted", () => {
  const err = new TypeError('Headers.append: "Bearer ya29.SECRET\nX" is an invalid header value.');
  const f = fetchFailure(err);
  assert.ok("detail" in f && !f.detail.includes("ya29"), JSON.stringify(f));
});

/* What the user is told, and whether a retry could duplicate */

const all: Failure[] = [
  { kind: "not-sent", detail: "x" },
  { kind: "unknown", detail: "x" },
  { kind: "created-unread", detail: "x" },
  { kind: "auth" },
  { kind: "no-access", detail: "x" },
  { kind: "scope" },
  { kind: "rejected", detail: "x" },
];
test("'Nothing was created' appears exactly when the event can't exist", () => {
  for (const f of all) {
    const says = /Nothing was created/.test(Object.values(failureText(f, "Home")).join(" "));
    assert.equal(says, !mayExist(f), f.kind);
  }
  assert.deepEqual(
    all.filter(mayExist).map((f) => f.kind),
    ["unknown", "created-unread"],
  );
});

/* Setup helpers */

test("validClientId accepts Google's format only", () => {
  assert.equal(validClientId("123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com"), true);
  assert.equal(validClientId(""), false);
  assert.equal(validClientId("abc.apps.googleusercontent.com"), false);
  assert.equal(validClientId(" 123-abc.apps.googleusercontent.com"), false);
});
test("loginHint only when the account name is an address", () => {
  assert.equal(loginHint("someone@example.com"), "someone@example.com");
  assert.equal(loginHint("Work"), undefined);
});
test("googleCalendarDayUrl opens that day on the web", () => {
  assert.equal(googleCalendarDayUrl(new Date(2026, 9, 6)), "https://calendar.google.com/calendar/r/day/2026/10/6");
});

test("links open in the account that made the event, not the browser's default one", () => {
  assert.equal(
    googleCalendarDayUrl(new Date(2026, 9, 6), "someone@example.com"),
    "https://calendar.google.com/calendar/r/day/2026/10/6?authuser=someone%40example.com",
  );
  assert.equal(
    withAuthUser("https://www.google.com/calendar/event?eid=EID", "someone@example.com"),
    "https://www.google.com/calendar/event?eid=EID&authuser=someone%40example.com",
  );
  assert.equal(
    withAuthUser("https://www.google.com/calendar/event?eid=EID", undefined),
    "https://www.google.com/calendar/event?eid=EID",
  );
});

/* A real events.insert reply (redacted), captured 2026-09-28 in RAY-7's live test */

const REAL_INSERT = JSON.parse(
  readFileSync(join(__dirname, "fixtures/google-insert-meet.json"), "utf8"),
) as GoogleEvent;

test("real insert reply → ready, with a Meet link CalNav's join link recognizes", () => {
  const s = meetState(REAL_INSERT);
  assert.equal(s.status, "ready");
  assert.match(s.link ?? "", /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/);
  assert.match(REAL_INSERT.iCalUID, /@google\.com$/);
  assert.match(REAL_INSERT.htmlLink, /^https:\/\/www\.google\.com\/calendar\/event\?eid=/);
  assert.equal(typeof REAL_INSERT.creator?.email, "string");
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log("ok  ", name);
    } catch (e) {
      failed++;
      console.log("FAIL", name, "\n     ", (e as Error).message);
    }
  }
  process.exit(failed ? 1 : 0);
})();
