import { describe, expect, it } from "vitest";
import { buildUpdatePostRequest, canEditPost, editModes, retryableAccounts, validateEditPost } from "./edit-post";

const NOW = new Date(2026, 11, 7, 12, 0);

describe("canEditPost", () => {
  it("allows drafts and scheduled posts created in PublishQ", () => {
    expect(canEditPost({ status: "DRAFT", source: "PUBLISHQ" })).toBe(true);
    expect(canEditPost({ status: "SCHEDULED", source: "PUBLISHQ" })).toBe(true);
    expect(canEditPost({ status: "PUBLISHED", source: "PUBLISHQ" })).toBe(false);
    expect(canEditPost({ status: "DRAFT", source: "IMPORTED" })).toBe(false);
  });
});

describe("editModes", () => {
  it("offers publish now only for drafts", () => {
    expect(editModes("DRAFT").map((mode) => mode.value)).toEqual(["keep", "schedule", "now"]);
    expect(editModes("SCHEDULED").map((mode) => mode.value)).toEqual(["keep", "schedule"]);
  });
});

describe("buildUpdatePostRequest", () => {
  const post = { content: "Hello" };
  const base = { content: "Hello", mode: "keep" as const, scheduleDate: null, scheduleTime: "09:00" };

  it("sends nothing when nothing changed", () => {
    expect(buildUpdatePostRequest(post, base)).toBeUndefined();
    expect(buildUpdatePostRequest(post, { ...base, content: " Hello " })).toBeUndefined();
  });

  it("sends only the changed text", () => {
    expect(buildUpdatePostRequest(post, { ...base, content: "Hello again" })).toEqual({ content: "Hello again" });
  });

  it("reschedules at the picked local time", () => {
    expect(
      buildUpdatePostRequest(post, {
        ...base,
        mode: "schedule",
        scheduleDate: new Date(2026, 11, 8),
        scheduleTime: "10:45",
      }),
    ).toEqual({ scheduledAt: new Date(2026, 11, 8, 10, 45).toISOString() });
  });

  it("publishes a draft now", () => {
    expect(buildUpdatePostRequest(post, { ...base, mode: "now" })).toEqual({ publishNow: true });
  });
});

describe("validateEditPost", () => {
  it("needs a future time when rescheduling", () => {
    const today = new Date(2026, 11, 7);
    expect(
      validateEditPost({ content: "", mode: "schedule", scheduleDate: today, scheduleTime: "11:00" }, NOW).scheduleTime,
    ).toBeDefined();
    expect(
      validateEditPost({ content: "", mode: "schedule", scheduleDate: today, scheduleTime: "12:15" }, NOW),
    ).toEqual({});
    expect(
      validateEditPost({ content: "", mode: "schedule", scheduleDate: null, scheduleTime: "12:15" }, NOW).scheduleDate,
    ).toBeDefined();
  });
});

describe("retryableAccounts", () => {
  const account = (status: "FAILED" | "PUBLISHED", canRetry?: boolean) => ({
    accountId: `${status}-${canRetry}`,
    platform: "TWITTER" as const,
    accountName: "@a",
    status,
    ...(canRetry === undefined
      ? {}
      : {
          failure: {
            kind: "TRANSIENT" as const,
            title: "t",
            whatHappened: "w",
            whatToDo: "d",
            canRetry,
            checkPlatformFirst: false,
          },
        }),
  });

  it("keeps failed accounts unless the failure says a retry cannot help", () => {
    const ids = retryableAccounts({
      accounts: [account("FAILED", true), account("FAILED", false), account("FAILED"), account("PUBLISHED")],
    }).map((item) => item.accountId);
    expect(ids).toEqual(["FAILED-true", "FAILED-undefined"]);
  });
});
