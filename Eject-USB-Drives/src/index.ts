import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { environment, showHUD } from "@raycast/api";

type EjectResult = {
  outcome: "request-accepted" | "skipped" | "failed";
  completion: "confirmed-removed" | "still-present" | "unverified";
  reason: string;
  models: string[];
  targetDeviceId: string | null;
  requestStartedAt: string | null;
  requestCode: number | null;
  vetoType: number | null;
};

function parseResult(value: unknown): EjectResult {
  if (!value || typeof value !== "object") throw new Error("Invalid result");
  const {
    outcome,
    completion,
    reason,
    models,
    targetDeviceId,
    requestStartedAt = null,
    requestCode,
    vetoType,
  } = value as Record<string, unknown>;
  if (
    (outcome !== "request-accepted" &&
      outcome !== "skipped" &&
      outcome !== "failed") ||
    (completion !== "confirmed-removed" &&
      completion !== "still-present" &&
      completion !== "unverified") ||
    typeof reason !== "string" ||
    !reason.trim() ||
    !Array.isArray(models) ||
    !models.every((model) => typeof model === "string") ||
    (targetDeviceId !== null && typeof targetDeviceId !== "string") ||
    (requestStartedAt !== null &&
      (typeof requestStartedAt !== "string" ||
        !Number.isFinite(Date.parse(requestStartedAt)))) ||
    (requestCode !== null &&
      (typeof requestCode !== "number" || !Number.isInteger(requestCode))) ||
    (vetoType !== null &&
      (typeof vetoType !== "number" || !Number.isInteger(vetoType))) ||
    (outcome === "request-accepted") !== (requestCode === 0) ||
    (completion === "confirmed-removed" && outcome !== "request-accepted")
  )
    throw new Error("Invalid device result");
  return {
    outcome,
    completion,
    reason,
    models,
    targetDeviceId,
    requestStartedAt,
    requestCode,
    vetoType,
  };
}

function parseReport(raw: string) {
  const { schemaVersion, status, error, results } = JSON.parse(raw) as Record<
    string,
    unknown
  >;
  if (
    schemaVersion !== 1 ||
    (status !== "completed" && status !== "no-target" && status !== "error") ||
    (status === "error" ? typeof error !== "string" : error !== null) ||
    !Array.isArray(results) ||
    (status === "no-target" && results.length !== 0) ||
    (status === "completed" && results.length === 0)
  )
    throw new Error("Invalid eject report");
  return { status, error, results: results.map(parseResult) };
}

function formatSummary({
  status,
  results,
}: ReturnType<typeof parseReport>): string {
  if (status === "error") return "Could not check connected drives";
  if (status === "no-target") return "No USB drives or SD cards to eject";

  const removed = results.filter(
    (result) => result.completion === "confirmed-removed",
  ).length;
  const skipped = results.filter((result) => result.outcome === "skipped");
  const failed = results.filter((result) => result.outcome === "failed");
  const unknown = results.length - removed - skipped.length - failed.length;
  const counts = [
    removed && `${removed} ejected`,
    skipped.length && `${skipped.length} skipped`,
    failed.length && `${failed.length} failed`,
    unknown && `${unknown} unconfirmed`,
  ]
    .filter(Boolean)
    .join(", ");
  const reasons = [failed[0]?.reason, skipped[0]?.reason]
    .filter(Boolean)
    .join(" ");
  const summary = reasons ? `${counts}. ${reasons}` : counts;
  const maxLength = 120;
  const vetoType = failed[0]?.vetoType;
  if (vetoType != null && [2, 3, 4, 5, 6].includes(vetoType)) {
    const prefix = results.length === 1 ? `${counts}.` : summary;
    const withHint = `${prefix} Close apps using the drive and retry.`;
    if (withHint.length <= maxLength) return withHint;
  }
  return summary.slice(0, maxLength);
}

export default async function main(): Promise<void> {
  if (process.platform !== "win32")
    return showHUD("This command requires Windows");
  let report;
  try {
    const { stdout } = await promisify(execFile)(
      "powershell.exe",
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        `${environment.assetsPath}\\eject.ps1`,
      ],
      { windowsHide: true, encoding: "utf8" },
    );
    report = parseReport(stdout);
  } catch {
    return showHUD("Could not verify ejection results");
  }
  console.log(JSON.stringify(report));
  await showHUD(formatSummary(report));
}
