import type { Post, PostAccount, UpdatePostRequest } from "@publishq/sdk";
import { MIN_SCHEDULE_LEAD_MS } from "./posts";
import { combineDateAndTime } from "./schedule";

export type EditMode = "keep" | "schedule" | "now";

export interface EditPostValues {
  content: string;
  mode: EditMode;
  scheduleDate: Date | null;
  scheduleTime: string;
}

export function canEditPost(post: Pick<Post, "status" | "source">): boolean {
  return post.source !== "IMPORTED" && (post.status === "DRAFT" || post.status === "SCHEDULED");
}

/** A draft can be scheduled or published; a scheduled post can be moved to another time. */
export function editModes(status: Post["status"]): { value: EditMode; title: string }[] {
  if (status === "DRAFT") {
    return [
      { value: "keep", title: "Keep as Draft" },
      { value: "schedule", title: "Schedule" },
      { value: "now", title: "Publish Now" },
    ];
  }
  return [
    { value: "keep", title: "Keep the Scheduled Time" },
    { value: "schedule", title: "Reschedule" },
  ];
}

export function validateEditPost(
  values: EditPostValues,
  now: Date = new Date(),
): Partial<Record<keyof EditPostValues, string>> {
  const errors: Partial<Record<keyof EditPostValues, string>> = {};
  if (values.mode === "schedule") {
    if (!values.scheduleDate) {
      errors.scheduleDate = "Pick a date";
    } else if (
      combineDateAndTime(values.scheduleDate, values.scheduleTime).getTime() <
      now.getTime() + MIN_SCHEDULE_LEAD_MS
    ) {
      errors.scheduleTime = "Pick a time at least a minute from now";
    }
  }
  return errors;
}

/** Only what changed, so an unchanged text never overwrites per-account text set in PublishQ. */
export function buildUpdatePostRequest(
  post: Pick<Post, "content">,
  values: EditPostValues,
): UpdatePostRequest | undefined {
  const body: UpdatePostRequest = {};
  if (values.content.trim() !== post.content.trim()) {
    body.content = values.content.trim();
  }
  if (values.mode === "schedule" && values.scheduleDate) {
    body.scheduledAt = combineDateAndTime(values.scheduleDate, values.scheduleTime).toISOString();
  }
  if (values.mode === "now") {
    body.publishNow = true;
  }
  return Object.keys(body).length > 0 ? body : undefined;
}

export function retryableAccounts(post: Pick<Post, "accounts">): PostAccount[] {
  return post.accounts.filter((account) => account.status === "FAILED" && account.failure?.canRetry !== false);
}
