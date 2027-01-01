import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

// Raycast's runtime is not available under `node --test`: stub its OAuth wrapper
// and resolve the extensionless imports that `ray build` bundles.
const stub = (source: string) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@raycast/utils") {
      return stub("export const withAccessToken = () => (fn) => fn;");
    }
    if (specifier.endsWith("/withZoomAuth")) {
      return stub('export const zoom = {}; export const getOAuthToken = () => "token";');
    }
    return nextResolve(
      specifier.startsWith(".") && !/\.[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier,
      context,
    );
  },
});

const { deleteMeeting } = await import("../src/api/meetings.ts");
const { default: deleteMeetingTool, confirmation } = await import("../src/tools/delete-meeting.ts");

const details = { join_url: "https://zoom.us/j/1", duration: 30, start_time: "2027-01-05T10:00:00Z" };
const meetings: Record<string, object> = {
  "123": {
    ...details,
    id: 123,
    type: 8,
    occurrences: [
      { occurrence_id: "1700000000000", start_time: "2027-01-05T10:00:00Z" },
      { occurrence_id: "1700600000000", start_time: "2027-01-12T10:00:00Z" },
    ],
  },
  "456": { ...details, id: 456, type: 2 },
};

let requests: string[] = [];

globalThis.fetch = async (input, init) => {
  const path = String(input).replace("https://api.zoom.us/v2", "");
  const method = init?.method ?? "GET";
  requests.push(`${method} ${path}`);
  return method === "GET" ? Response.json(meetings[path.split("/")[2]]) : new Response(null, { status: 204 });
};

beforeEach(() => {
  requests = [];
});

test("deletes only the selected session of a recurring meeting", async () => {
  await deleteMeeting("123", "2027-01-12T10:00:00Z");
  assert.deepEqual(requests, ["GET /meetings/123", "DELETE /meetings/123?occurrence_id=1700600000000"]);
});

test("deletes nothing when the session is not found", async () => {
  await assert.rejects(deleteMeeting("123", "2027-01-19T10:00:00Z"), /Nothing was deleted/);
  assert.deepEqual(requests, ["GET /meetings/123"]);
});

test("deletes a one-off meeting by id", async () => {
  await deleteMeeting("456");
  assert.deepEqual(requests, ["DELETE /meetings/456"]);
});

test("the AI tool deletes only the session with the given start time", async () => {
  await deleteMeetingTool({ meetingId: "123", start_time: "2027-01-12T10:00:00Z" });
  assert.deepEqual(requests, ["GET /meetings/123", "DELETE /meetings/123?occurrence_id=1700600000000"]);
});

test("the AI tool ignores the start time of a one-off meeting", async () => {
  await deleteMeetingTool({ meetingId: "456", start_time: "2027-01-05T10:00:00Z" });
  assert.equal(requests.at(-1), "DELETE /meetings/456");
});

test("the AI tool confirmation says whether one session or the whole series is deleted", async () => {
  const session = await confirmation({ meetingId: "123", start_time: "2027-01-12T10:00:00Z" });
  assert.match(session.message, /the selected session of this recurring meeting/);
  assert.match(session.info.find(({ name }) => name === "Start time")?.value ?? "", /Jan 12/);

  const series = await confirmation({ meetingId: "123" });
  assert.match(series.message, /all sessions of this recurring meeting/);

  const oneOff = await confirmation({ meetingId: "456" });
  assert.match(oneOff.message, /the selected meeting/);
});
