import { Action, Alert, confirmAlert, Icon, showToast, Toast } from "@raycast/api";
import { apiFetch } from "./api";
import { endpoints } from "./constants";
import { canReopen, getIncidentName, IncidentAction, isAcknowledged, isResolved } from "./incident";
import { IncidentItem } from "./interface";
import { getErrorMessage } from "./utils";

const titles: Record<IncidentAction, { loading: string; success: string; failure: string }> = {
  acknowledge: {
    loading: "Acknowledging incident...",
    success: "Incident acknowledged",
    failure: "Unable to acknowledge incident",
  },
  resolve: { loading: "Resolving incident...", success: "Incident resolved", failure: "Unable to resolve incident" },
  reopen: { loading: "Reopening incident...", success: "Incident reopened", failure: "Unable to reopen incident" },
};

async function confirm(incident: IncidentItem, action: IncidentAction) {
  if (action === "acknowledge") return true;

  return confirmAlert(
    action === "resolve"
      ? {
          title: "Resolve Incident?",
          message: `"${getIncidentName(incident)}" will be marked as resolved, and everyone who was alerted gets notified.`,
          primaryAction: { title: "Resolve", style: Alert.ActionStyle.Default },
        }
      : {
          title: "Reopen Incident?",
          message: `"${getIncidentName(incident)}" will be ongoing again.`,
          primaryAction: { title: "Reopen", style: Alert.ActionStyle.Default },
        },
  );
}

// Acknowledges, resolves or reopens an incident, with a toast for the result.
// The request names the incident's own team, so it also works when all teams are shown.
export async function updateIncident(incident: IncidentItem, action: IncidentAction, onChanged: () => void) {
  if (!(await confirm(incident, action))) return;

  const toast = await showToast({ style: Toast.Style.Animated, title: titles[action].loading });

  try {
    await apiFetch(`${endpoints.incidents}/${incident.id}/${action}`, {
      method: "POST",
      teamId: incident.attributes.team_id || undefined,
    });

    toast.style = Toast.Style.Success;
    toast.title = titles[action].success;
    onChanged();
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = titles[action].failure;
    toast.message = getErrorMessage(error);
  }
}

// The actions that change an incident's state: only the ones that apply to the state it's in
export function IncidentStateActions({ item, onChanged }: { item: IncidentItem; onChanged: () => void }) {
  if (isResolved(item)) {
    return canReopen(item, Date.now()) ? (
      <Action
        title="Reopen Incident"
        icon={Icon.ArrowCounterClockwise}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "o" },
          Windows: { modifiers: ["ctrl", "shift"], key: "o" },
        }}
        onAction={() => updateIncident(item, "reopen", onChanged)}
      />
    ) : null;
  }

  return (
    <>
      {!isAcknowledged(item) && (
        <Action
          title="Acknowledge Incident"
          icon={Icon.Eye}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "a" },
            Windows: { modifiers: ["ctrl", "shift"], key: "a" },
          }}
          onAction={() => updateIncident(item, "acknowledge", onChanged)}
        />
      )}
      <Action
        title="Resolve Incident"
        icon={Icon.CheckCircle}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "r" },
          Windows: { modifiers: ["ctrl", "shift"], key: "r" },
        }}
        onAction={() => updateIncident(item, "resolve", onChanged)}
      />
    </>
  );
}
