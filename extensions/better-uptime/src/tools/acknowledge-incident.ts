import { confirmIncidentAction, IncidentInput, runIncidentAction } from "../tool-incident";

export const confirmation = confirmIncidentAction((name) => `Acknowledge "${name}"?`);

/**
 * Acknowledge an ongoing incident, which pauses its escalation. Get the incident's ID from get-incidents first.
 */
export default async function (input: IncidentInput) {
  return runIncidentAction("acknowledge", input);
}
