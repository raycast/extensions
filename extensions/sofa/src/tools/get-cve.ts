import { cveDetails } from "../sofa/query";
import { answer } from "./shared";

type Input = {
  /** The CVE ID, e.g. "CVE-2026-111497". */
  id: string;
};

/**
 * Details of one CVE: whether it is actively exploited or in the CISA KEV catalog (with due date),
 * component, impact, Apple's description and every release on every platform that fixes it.
 */
export default async function (input: Input) {
  return answer((dataset) => cveDetails(dataset, input.id));
}
