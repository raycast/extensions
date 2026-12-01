import { createInterface } from "node:readline";
import { appendFileSync } from "node:fs";

// This process only serves invented data and never imports or contacts Yogurt.
const scenario = process.env.STUB_SCENARIO ?? "ok";
const log = (entry) => {
  if (process.env.STUB_LOG)
    appendFileSync(process.env.STUB_LOG, JSON.stringify(entry) + "\n");
};
log({ pid: process.pid, noLaunch: process.env.YOGURT_MCP_NO_LAUNCH });
const meetings = [
  {
    id: "fictional-garden",
    title: "Community garden",
    start: "2026-04-02T15:00:00.000Z",
    end: "2026-04-02T15:30:00.000Z",
    people: ["Mira Example"],
    attendees: [{ name: "Mira Example", email: "mira@example.invalid" }],
    recording: false,
    folders: [],
    app: null,
  },
  {
    id: "fictional-library",
    title: "Library planning",
    start: "2026-04-03T17:00:00.000Z",
    end: null,
    people: [],
    attendees: [],
    recording: false,
    folders: [],
    app: null,
  },
];
if (scenario === "closed") {
  process.stderr.write(
    "Yogurt isn't running, and it couldn't be opened. Open Yogurt, then try again.\n",
  );
  process.exit(1);
}
const send = (id, result) =>
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
const content = (text, isError = false) => ({
  content: [{ type: "text", text }],
  ...(isError ? { isError: true } : {}),
});
const input = createInterface({ input: process.stdin });
input.on("close", () => process.exit(0));
input.on("line", (line) => {
  const message = JSON.parse(line);
  if (message.id === undefined) return;
  if (scenario === "hang-connect") return;
  if (message.method === "initialize") {
    send(message.id, {
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "fictional-yogurt", version: "1.0.0" },
    });
    return;
  }
  if (message.method !== "tools/call") {
    send(message.id, {});
    return;
  }
  const { name, arguments: args } = message.params;
  log({ name, args });
  if (scenario === "hang-tool") return;
  if (scenario === "disconnect") {
    process.exit(0);
  }
  if (scenario === "reads-off") {
    send(
      message.id,
      content(
        "Yogurt has connecting AI apps turned off. The person can turn it on in Yogurt: Settings, AI apps.",
        true,
      ),
    );
    return;
  }
  if (scenario === "writes-off") {
    send(
      message.id,
      content(
        'Yogurt lets AI apps read meetings but not change them. The person can allow changes in Yogurt: Settings, AI apps, "Let AI apps make changes".',
        true,
      ),
    );
    return;
  }
  if (scenario === "invalid-json") {
    send(message.id, content("{bad"));
    return;
  }
  if (scenario === "invalid-shape") {
    send(message.id, content('[{"id":42}]'));
    return;
  }
  if (scenario === "non-text") {
    send(message.id, {
      content: [{ type: "image", data: "AA==", mimeType: "image/png" }],
    });
    return;
  }
  if (scenario === "rpc-error") {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: message.id,
        error: { code: -32603, message: "Fictional internal failure" },
      }) + "\n",
    );
    return;
  }
  if (scenario === "refusal") {
    send(message.id, content(process.env.STUB_REFUSAL, true));
    return;
  }
  let value;
  switch (name) {
    case "list_meetings":
      value =
        scenario === "empty"
          ? []
          : meetings
              .filter((meeting) => !args.before || meeting.start < args.before)
              .slice(0, args.limit);
      break;
    case "search":
      value =
        scenario === "empty"
          ? []
          : [
              {
                meeting_id: meetings[0].id,
                title: meetings[0].title,
                start: meetings[0].start,
                snippet: "Plant **herbs** by the path.",
              },
            ];
      break;
    case "get_meeting": {
      const meeting = meetings.find((item) => item.id === args.id);
      if (!meeting) {
        send(
          message.id,
          content(
            'No meeting with id "missing". list_meetings or search gives the ids.',
            true,
          ),
        );
        return;
      }
      value = {
        ...meeting,
        calendar_event: null,
        suggested_folder: null,
        myNotes: "",
        summary:
          meeting.id === meetings[0].id
            ? "## Decision\n\nPlant herbs by the path."
            : null,
      };
      break;
    }
    case "get_transcript":
      send(
        message.id,
        content("[00:04] Mira Example: Plant herbs by the path."),
      );
      return;
    case "export_meeting":
      send(
        message.id,
        content(
          "# Community garden\n\n## Notes\n\nPlant herbs.\n\n## Transcript\n\n[00:04] Mira Example: Plant herbs by the path.",
        ),
      );
      return;
    case "upcoming_meetings":
      if (scenario === "calendar-off") {
        send(
          message.id,
          content(
            "Yogurt can't read the calendar (it has no access). The person can connect it in Yogurt: Settings, Calendars.",
          ),
        );
        return;
      }
      value =
        scenario === "empty"
          ? []
          : [
              {
                event_id: "fictional-event",
                title: "Garden follow-up",
                start: "2026-04-04T15:00:00.000Z",
                end: "2026-04-04T15:30:00.000Z",
                calendar: "Community",
                attendees: meetings[0].attendees,
                meeting_id: null,
                meeting_link: null,
              },
            ];
      break;
    case "ask":
      value = {
        answer: scenario === "empty" ? "" : "We decided to plant herbs. [1]",
        ...(scenario === "partial"
          ? {
              note: "The answer took too long and was stopped; this is what was written.",
            }
          : {}),
        sources:
          scenario === "empty"
            ? []
            : [
                {
                  n: 1,
                  meeting_id: meetings[0].id,
                  title: meetings[0].title,
                  start: meetings[0].start,
                  at: "00:04",
                  excerpt: "Plant herbs by the path.",
                },
              ],
      };
      break;
    case "start_recording":
      value = { ...meetings[0], recording: true };
      break;
    case "stop_recording":
      send(
        message.id,
        content(
          'Stopped recording "Community garden". Yogurt is finishing the transcript and writing the summary.',
        ),
      );
      return;
    case "pause_recording":
      send(message.id, content('Paused recording "Community garden".'));
      return;
    case "resume_recording":
      send(message.id, content('Recording "Community garden" again.'));
      return;
    default:
      send(message.id, content("Unknown fictional tool.", true));
      return;
  }
  send(message.id, content(JSON.stringify(value)));
});
