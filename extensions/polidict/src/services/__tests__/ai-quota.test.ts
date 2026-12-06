import { showToast, Toast } from "@raycast/api";
import { describe, expect, it, vi } from "vitest";
import { ApiError, BadRequestError } from "../../api/rest-client";
import { currentAiQuota, formatAiQuota, isAiLimitError, isAiQuotaSpent, showAiLimitToast } from "../ai-quota";

const now = new Date("2026-10-20T12:00:00Z");
const quota = (remaining: number, resetAt: string) => ({
  limit: 3,
  used: 3 - remaining,
  remaining,
  resetAt: new Date(resetAt),
});

describe("currentAiQuota", () => {
  it("is null for unlimited accounts", () => {
    expect(currentAiQuota(null, now)).toBeNull();
    expect(currentAiQuota(undefined, now)).toBeNull();
  });

  it("reports the remaining uses before the reset", () => {
    expect(currentAiQuota(quota(1, "2026-10-21T00:00:00Z"), now)).toEqual({
      limit: 3,
      remaining: 1,
    });
  });

  it("restores the full allowance once the reset has passed", () => {
    expect(currentAiQuota(quota(0, "2026-10-20T00:00:00Z"), now)).toEqual({
      limit: 3,
      remaining: 3,
    });
  });

  it("reads a cached profile whose reset time is a string", () => {
    const cached = JSON.parse(JSON.stringify(quota(-1, "2026-10-21T00:00:00Z")));
    expect(currentAiQuota(cached, now)).toEqual({ limit: 3, remaining: 0 });
  });
});

describe("isAiQuotaSpent", () => {
  it("is true only when a free allowance is used up", () => {
    expect(isAiQuotaSpent({ limit: 3, remaining: 0 })).toBe(true);
    expect(isAiQuotaSpent({ limit: 3, remaining: 2 })).toBe(false);
    expect(isAiQuotaSpent(null)).toBe(false);
  });
});

describe("formatAiQuota", () => {
  it("shows the uses left or that the allowance is spent", () => {
    expect(formatAiQuota({ limit: 3, remaining: 2 })).toBe("2 of 3 free AI requests left today");
    expect(formatAiQuota({ limit: 3, remaining: 0 })).toBe("You've used today's 3 free AI requests");
  });
});

describe("isAiLimitError", () => {
  it("matches only the daily AI limit error", () => {
    expect(isAiLimitError(new BadRequestError(JSON.stringify({ errorCode: "AI_DAILY_LIMIT_REACHED" })))).toBe(true);
    expect(isAiLimitError(new BadRequestError(JSON.stringify({ errorCode: "OTHER" })))).toBe(false);
    expect(isAiLimitError(new ApiError(429, "Too many requests"))).toBe(false);
  });
});

describe("showAiLimitToast", () => {
  it("shows the limit message with a Plus action", async () => {
    await showAiLimitToast();
    const toast = await vi.mocked(showToast).mock.results[0]?.value;
    expect(toast).toMatchObject({
      style: Toast.Style.Failure,
      primaryAction: { title: "Get Polidict Plus" },
    });
  });
});
