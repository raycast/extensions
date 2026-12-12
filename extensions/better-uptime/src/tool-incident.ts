import { Tool } from "@raycast/api";
import { apiFetch } from "./api";
import { endpoints } from "./constants";
import { getIncidentName, IncidentAction } from "./incident";
import { IncidentItem } from "./interface";
import { describeIncident } from "./tool-data";
import { formatDateTime } from "./utils";

export type IncidentInput = {
  /**
   * The ID of the incident, as returned by get-incidents. Never guess it: call get-incidents first.
   */
  incidentId: string;
  /**
   * The incident's `team_id` from get-incidents, like "t123". Pass it whenever get-incidents returned one.
   */
  teamId?: string;
};

function getPath({ incidentId }: IncidentInput) {
  const id = String(incidentId ?? "").trim();
  if (!id) throw new Error("An incident ID is needed. Get it from get-incidents.");

  return `${endpoints.incidents}/${encodeURIComponent(id)}`;
}

// Shows the incident before anything is changed, so it's clear which one the AI picked
export function confirmIncidentAction(question: (name: string) => string) {
  const confirmation: Tool.Confirmation<IncidentInput> = async (input) => {
    try {
      const { data: incident } = await apiFetch<{ data: IncidentItem }>(getPath(input), {
        teamId: input.teamId?.trim() || undefined,
      });

      return {
        message: question(getIncidentName(incident)),
        info: [
          { name: "Incident", value: getIncidentName(incident) },
          { name: "Cause", value: incident.attributes.name ? (incident.attributes.cause ?? undefined) : undefined },
          { name: "Status", value: incident.attributes.status },
          {
            name: "Started",
            value: incident.attributes.started_at ? formatDateTime(incident.attributes.started_at) : undefined,
          },
          { name: "Team", value: incident.attributes.team_name },
        ],
      };
    } catch {
      // The incident couldn't be looked up, so the action will report why. The ID is still worth showing.
      return {
        message: question(`incident ${input.incidentId}`),
        info: [{ name: "Incident ID", value: String(input.incidentId) }],
      };
    }
  };

  return confirmation;
}

export async function runIncidentAction(action: IncidentAction, input: IncidentInput) {
  const result = await apiFetch<{ data?: IncidentItem } | undefined>(`${getPath(input)}/${action}`, {
    method: "POST",
    teamId: input.teamId?.trim() || undefined,
  });

  return result?.data ? { incident: describeIncident(result.data) } : { incident_id: input.incidentId, done: true };
}
