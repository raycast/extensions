import { confirmIncidentAction, IncidentInput, runIncidentAction } from "../tool-incident";

export const confirmation = confirmIncidentAction(
  (name) => `Resolve "${name}"? Everyone who was alerted gets notified.`,
);

/**
 * Resolve an ongoing incident. Get the incident's ID from get-incidents first.
 */
export default async function (input: IncidentInput) {
  return runIncidentAction("resolve", input);
}
