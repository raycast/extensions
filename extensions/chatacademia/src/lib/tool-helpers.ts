import { getPreferenceValues } from "@raycast/api";
import { cleanAnalysisInput, getAnalysisTool } from "./analysis-tools";
import { runAnalysisTool } from "./api";
import { truncate } from "./markdown";

export type ConfirmationResult = { message: string; info: Array<{ name: string; value: string }> };

// AI tools: ask before spending credits unless the user turned that off in
// the extension preferences.
export function shouldConfirmCredits(): boolean {
  return getPreferenceValues<Preferences>().confirmCredits !== false;
}

export function creditConfirmation(
  action: string,
  credits: string,
  info: Array<{ name: string; value?: string }>,
): ConfirmationResult | undefined {
  if (!shouldConfirmCredits()) return undefined;
  return {
    message: `${action}? This uses ${credits}.`,
    info: info
      .filter((item) => item.value)
      .map((item) => ({ name: item.name, value: truncate(item.value ?? "", 300) })),
  };
}

export function analysisConfirmation(name: string, raw: Record<string, unknown>): ConfirmationResult | undefined {
  const tool = getAnalysisTool(name);
  // Rejects empty required lists before the user is asked to spend credits.
  const input = cleanAnalysisInput(name, raw);
  const count = typeof input.count === "number" ? input.count : 10;
  const base = tool.perQuestion ? tool.baseCredits * count : tool.baseCredits;
  return creditConfirmation(`Run ${tool.title}`, `about ${base} ChatAcademia credits plus model usage`, [
    ...tool.fields
      .filter((field) => typeof input[field.id] === "string" || typeof input[field.id] === "number")
      .slice(0, 3)
      .map((field) => ({ name: field.title, value: String(input[field.id]) })),
  ]);
}

export async function runAnalysis(name: string, input: Record<string, unknown>) {
  return runAnalysisTool(name, cleanAnalysisInput(name, input));
}
