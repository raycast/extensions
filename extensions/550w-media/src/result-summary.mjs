import { taskQuery } from "./task-query.mjs";
import { publicUrl } from "./api.mjs";

// Only consume documented result fields, never original/upload/thumbnail URLs.
export function resultSummary(action, result, fallbackId = "") {
  const data = action.startsWith("image")
    ? (result?.task ?? result ?? {})
    : (result ?? {});
  const accepted = result?.code === 200;
  const taskId = data.taskId ?? fallbackId;
  let status = accepted ? (data.status ?? "unknown") : "rejected";
  if (status === "accepted") status = "waiting";
  let url;
  const candidate =
    action === "share" || action === "receipt_query"
      ? (result?.data?.video ?? data.resultUrl)
      : data.resultUrl;
  if (
    accepted &&
    (status === "success" || (action === "share" && !data.status)) &&
    typeof candidate === "string"
  ) {
    try {
      url = publicUrl(candidate);
    } catch {
      /* Invalid result links are never actionable. */
    }
  }
  if (action === "share" && accepted && !data.status)
    status = url ? "success" : "unknown";
  return {
    status,
    taskId: typeof taskId === "string" && taskId.trim() ? taskId : undefined,
    failure:
      status === "failed" || status === "rejected"
        ? String(
            data.failReason ||
              result?.message ||
              "No failure details available",
          )
        : undefined,
    url,
  };
}

// A transport success alone does not confirm a billable operation.
export function confirmedSubmission(action, result) {
  if (result?.code !== 200) return false;
  if (action === "share") return Boolean(resultSummary(action, result).url);
  return (
    (action === "video" || action === "image") &&
    Boolean(taskQuery(action, result))
  );
}
