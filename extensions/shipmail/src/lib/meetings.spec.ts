import { describe, expect, test } from "bun:test";

import { joinable, upcoming } from "./meetings";

const NOW = Date.parse("2026-12-01T10:00:00Z");

function event(title: string, videoUrl: string | null, start = "2026-12-01T10:05:00Z") {
  return {
    title,
    video_url: videoUrl,
    all_day: false,
    status: "confirmed" as const,
    start,
    end: "2026-12-01T11:00:00Z",
  };
}

describe("Join Next Meeting links", () => {
  test("skips links that are not http(s) and joins the next meeting with one", () => {
    const meetings = upcoming(
      [
        event("Script", "javascript:alert(1)", "2026-12-01T09:55:00Z"),
        event("File", "file:///etc/passwd", "2026-12-01T09:58:00Z"),
        event("Broken", "not a url", "2026-12-01T09:59:00Z"),
        event("Standup", "https://meet.example.com/abc"),
      ],
      NOW,
    );
    expect(meetings.map((meeting) => meeting.title)).toEqual(["Standup"]);
    expect(joinable(meetings, NOW)?.url).toBe("https://meet.example.com/abc");
  });

  test("accepts http links and normalizes them", () => {
    expect(upcoming([event("Call", "HTTP://Zoom.example.com/j/1")], NOW)[0]?.url).toBe("http://zoom.example.com/j/1");
  });
});
