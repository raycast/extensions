import { getCurrentPlan } from "../lib/api";

/**
 * Read the user's ChatAcademia plan and access status (plan or null, active, trial, lifetime). Free. Use it when the user asks about their plan or why a request was refused. Never quote prices; point to the ChatAcademia app for plan changes.
 */
export default async function tool() {
  return getCurrentPlan();
}
