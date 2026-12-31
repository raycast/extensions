function retryHint(value: string | null) {
  if (!value) return "";
  const seconds = /^\d+$/.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  return " Retry in " + seconds + (seconds === 1 ? " second." : " seconds.");
}

export async function requestError(response: Response) {
  const { status, headers } = response;
  const fallback: Record<number, string> = {
    401: "Update your AppLaunchFlow API key.",
    402: "API access requires AppLaunchFlow Pro or Growth.",
    403: "Check your plan, API key permissions and project access.",
    429: "Request limit reached.",
  };
  const problem = headers
    .get("content-type")
    ?.includes("application/problem+json")
    ? await response.json().catch(() => null)
    : null;
  const detail =
    typeof problem?.detail === "string"
      ? problem.detail.replace(/\s+/g, " ").trim()
      : "";
  const message =
    detail ||
    fallback[status] ||
    "AppLaunchFlow request failed (" + status + ").";
  const retry = retryHint(headers.get("Retry-After"));
  const hint = retry || (status === 429 ? " Retry later." : "");
  return new Error(hint ? message + "\n" + hint.trim() : message);
}
