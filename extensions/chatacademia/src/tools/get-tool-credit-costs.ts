import { getToolCreditCosts } from "../lib/api";

/**
 * List how many credits each ChatAcademia tool uses: base credits per call, question or citation, and whether model usage is added. Free.
 */
export default async function tool() {
  return getToolCreditCosts();
}
