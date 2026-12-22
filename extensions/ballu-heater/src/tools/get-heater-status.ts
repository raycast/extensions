import { openHeater } from "../lib/config";
import { toolLog } from "../lib/log";
import { toolError, toolResult } from "../lib/tool-result";

export default async function () {
  toolLog.debug("Tool invoked", { tool: "get-heater-status" });
  try {
    return await openHeater(async (heater) => toolResult(heater, { state: await heater.getState(), notes: [] }));
  } catch (error) {
    return toolError(error);
  }
}
