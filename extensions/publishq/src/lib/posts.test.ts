import { describe, expect, it } from "vitest";
import {
  buildCreatePostRequest,
  canDeletePost,
  PostContext,
  PostFormValues,
  postDate,
  postTitle,
  successMessage,
  validatePostForm,
} from "./posts";
import { EMPTY_TIKTOK_VALUES } from "./tiktok";

const NOW = new Date(2026, 10, 23, 12, 0);
const TOMORROW = new Date(2026, 10, 24);

const values = (overrides: Partial<PostFormValues> = {}): PostFormValues => ({
  content: "Hello world",
  files: [],
  accountIds: ["x-1"],
  mode: "draft",
  scheduleDate: null,
  scheduleTime: "09:30",
  ...EMPTY_TIKTOK_VALUES,
  ...overrides,
});

const context = (overrides: Partial<PostContext> = {}): PostContext => ({
  accounts: [
    { id: "x-1", platform: "TWITTER" },
    { id: "tt-1", platform: "TIKTOK" },
  ],
  libraryMediaIds: [],
  isVideo: false,
  ...overrides,
});

const tiktokInfo = {
  privacyLevelOptions: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"],
  commentDisabled: false,
  duetDisabled: false,
  stitchDisabled: false,
};

describe("validatePostForm", () => {
  it("accepts a draft with text and an account", () => {
    expect(validatePostForm(values(), context(), NOW)).toEqual({});
  });

  it("needs text or media, from disk or the library", () => {
    expect(validatePostForm(values({ content: "  " }), context(), NOW).content).toBeDefined();
    expect(validatePostForm(values({ content: "", files: ["/tmp/a.jpg"] }), context(), NOW)).toEqual({});
    expect(validatePostForm(values({ content: "" }), context({ libraryMediaIds: ["m-1"] }), NOW)).toEqual({});
  });

  it("refuses file types the API does not take", () => {
    expect(validatePostForm(values({ files: ["/tmp/notes.pdf", "/tmp/a.PNG"] }), context(), NOW).files).toContain(
      "notes.pdf",
    );
  });

  it("needs at least one account", () => {
    expect(validatePostForm(values({ accountIds: [] }), context(), NOW).accountIds).toBeDefined();
  });

  it("needs a date, and a time at least a minute ahead, when scheduling", () => {
    expect(validatePostForm(values({ mode: "schedule" }), context(), NOW).scheduleDate).toBeDefined();
    const today = new Date(2026, 10, 23);
    expect(
      validatePostForm(values({ mode: "schedule", scheduleDate: today, scheduleTime: "11:45" }), context(), NOW)
        .scheduleTime,
    ).toBeDefined();
    expect(
      validatePostForm(values({ mode: "schedule", scheduleDate: today, scheduleTime: "12:15" }), context(), NOW),
    ).toEqual({});
  });

  it("asks for TikTok settings only when a TikTok account is picked", () => {
    expect(validatePostForm(values(), context(), NOW).tiktokPrivacy).toBeUndefined();
    const errors = validatePostForm(values({ accountIds: ["tt-1"] }), context({ tiktokCreatorInfo: tiktokInfo }), NOW);
    expect(errors.tiktokPrivacy).toBeDefined();
  });
});

describe("buildCreatePostRequest", () => {
  it("saves a draft when there is no time and no publishNow", () => {
    expect(buildCreatePostRequest(values({ content: "  Hi  " }), context())).toEqual({
      content: "Hi",
      accounts: [{ accountId: "x-1" }],
    });
  });

  it("schedules at the picked local date and time", () => {
    const body = buildCreatePostRequest(
      values({ mode: "schedule", scheduleDate: TOMORROW, scheduleTime: "09:30" }),
      context(),
    );
    expect(body.scheduledAt).toBe(new Date(2026, 10, 24, 9, 30).toISOString());
    expect(body.publishNow).toBeUndefined();
  });

  it("never sends scheduledAt with publishNow", () => {
    const body = buildCreatePostRequest(values({ mode: "now", scheduleDate: TOMORROW }), context());
    expect(body.publishNow).toBe(true);
    expect(body.scheduledAt).toBeUndefined();
  });

  it("puts library media before uploaded media", () => {
    expect(buildCreatePostRequest(values(), context({ libraryMediaIds: ["lib"] }), ["up"]).mediaIds).toEqual([
      "lib",
      "up",
    ]);
    expect(buildCreatePostRequest(values(), context()).mediaIds).toBeUndefined();
  });

  it("adds TikTok settings to TikTok accounts only", () => {
    const body = buildCreatePostRequest(
      values({ accountIds: ["x-1", "tt-1"], tiktokPrivacy: "PUBLIC_TO_EVERYONE", tiktokAllowComment: true }),
      context({ tiktokCreatorInfo: tiktokInfo, isVideo: true }),
    );
    expect(body.accounts[0]).toEqual({ accountId: "x-1" });
    expect(body.accounts[1]).toEqual({
      accountId: "tt-1",
      platformSpecificSettings: {
        privacyLevel: "PUBLIC_TO_EVERYONE",
        disableComment: false,
        disableDuet: true,
        disableStitch: true,
        brandOrganicToggle: false,
        brandContentToggle: false,
        videoMadeWithAi: false,
      },
    });
  });
});

describe("postTitle", () => {
  it("uses the first non-empty line and truncates long text", () => {
    expect(postTitle({ content: "\n  First line \nsecond" })).toBe("First line");
    const title = postTitle({ content: "a".repeat(100) }, 20);
    expect(title).toHaveLength(20);
    expect(title.endsWith("…")).toBe(true);
  });

  it("names posts without text", () => {
    expect(postTitle({ content: "", mediaIds: ["m"] })).toBe("Media post");
    expect(postTitle({ content: "" })).toBe("Untitled post");
  });
});

describe("postDate", () => {
  const base = { createdAt: "2026-11-01T00:00:00Z" };
  it("prefers published, then scheduled, then created", () => {
    expect(postDate({ ...base, status: "PUBLISHED", publishedAt: "2026-11-03T00:00:00Z" }).toISOString()).toBe(
      "2026-11-03T00:00:00.000Z",
    );
    expect(postDate({ ...base, status: "SCHEDULED", scheduledAt: "2026-11-05T00:00:00Z" }).toISOString()).toBe(
      "2026-11-05T00:00:00.000Z",
    );
    expect(postDate({ ...base, status: "DRAFT" }).toISOString()).toBe("2026-11-01T00:00:00.000Z");
  });
});

describe("canDeletePost", () => {
  const account = (status: "DRAFT" | "PUBLISHED" | "PUBLISHING" | "FAILED") => ({
    accountId: "a",
    platform: "TWITTER" as const,
    accountName: "@a",
    status,
  });

  it("allows drafts, scheduled and failed posts", () => {
    expect(canDeletePost({ source: "PUBLISHQ", accounts: [account("DRAFT"), account("FAILED")] })).toBe(true);
  });

  it("refuses posts with any account publishing or published, and imported posts", () => {
    expect(canDeletePost({ source: "PUBLISHQ", accounts: [account("FAILED"), account("PUBLISHED")] })).toBe(false);
    expect(canDeletePost({ source: "PUBLISHQ", accounts: [account("PUBLISHING")] })).toBe(false);
    expect(canDeletePost({ source: "IMPORTED", accounts: [account("DRAFT")] })).toBe(false);
  });
});

describe("successMessage", () => {
  it("describes what happened", () => {
    expect(successMessage("draft", 2)).toBe("Draft saved");
    expect(successMessage("schedule", 1)).toBe("Scheduled for 1 account");
    expect(successMessage("now", 3)).toBe("Publishing to 3 accounts");
  });
});
