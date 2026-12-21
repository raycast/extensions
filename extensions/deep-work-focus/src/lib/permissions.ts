import { isRecord } from "./validate.ts";

export function parsePermissions(report: unknown) {
  if (!isRecord(report) || typeof report.accessibility !== "boolean" || !isRecord(report.automation)) {
    throw new Error("Invalid permission report");
  }
  const browsers = Object.entries(report.automation)
    .sort()
    .map(([name, value]) => {
      if (typeof value !== "string" || !["Allowed", "Denied", "Needs consent", "Unknown"].includes(value)) {
        throw new Error("Invalid browser permission");
      }
      return { name, status: value };
    });
  return { accessibility: report.accessibility, browsers };
}

export async function checkPermissions() {
  try {
    const bridge = await import("../daemon-bridge.ts");
    return parsePermissions(await bridge.checkPermissions());
  } catch {
    // Missing, older or unresponsive helper. Never infer consent from a missing result.
    return null;
  }
}
