import {
  Cache,
  Clipboard,
  Color,
  environment,
  getPreferenceValues,
  Icon,
  Keyboard,
  LaunchType,
  launchCommand,
  MenuBarExtra,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";

import { isFailing } from "./lib/format";
import { checkStatusIcon, getClient, incidentIcon, incidentTitle } from "./lib/raycast";
import { Check, Incident } from "./lib/types";

interface Summary {
  dashboardUrl: string;
  incidents: Incident[];
  failing: Check[];
  total: number;
}

// Raycast runs this command every 30s (the manifest interval); the "Refresh Every"
// preference decides which of these background runs actually call the API.
const cache = new Cache();
const LAST_FETCH_KEY = "menu-bar-last-fetch";
// Background runs do not land exactly on the interval: without this margin, a 1 minute
// period would only refresh every 90s.
const MARGIN_MS = 10_000;

function refreshDue(): boolean {
  if (environment.launchType === LaunchType.UserInitiated) return true;
  const periodMs = Number(getPreferenceValues<Preferences.MenuBar>().refreshInterval || 60) * 1000;
  const last = Number(cache.get(LAST_FETCH_KEY) ?? 0);
  return Date.now() - last >= periodMs - MARGIN_MS;
}

async function loadSummary(): Promise<Summary> {
  const client = getClient();
  const [dashboardUrl, incidents, checks] = await Promise.all([
    client.dashboardUrl(),
    client.listIncidents("active"),
    client.listChecks(),
  ]);
  cache.set(LAST_FETCH_KEY, String(Date.now()));
  return { dashboardUrl, incidents, failing: checks.filter(isFailing), total: checks.filter((c) => c.enabled).length };
}

async function openCommand(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open the command (is it enabled in Raycast?)" });
  }
}

export default function MenuBar() {
  // Decided once per run: the fetch updates the timestamp, which must not cancel it.
  const [due] = useState(refreshDue);
  const { data, isLoading, error } = useCachedPromise(loadSummary, [], {
    keepPreviousData: true,
    execute: due,
  });

  const openIncidents = data?.incidents.length ?? 0;
  const failing = data?.failing.length ?? 0;
  const ok = !error && openIncidents === 0 && failing === 0;
  const tint = error ? Color.SecondaryText : openIncidents > 0 ? Color.Red : failing > 0 ? Color.Orange : Color.Green;
  const tooltip = error
    ? `SolidPing: ${error.message}`
    : ok
      ? `SolidPing: all ${data?.total ?? 0} checks are up`
      : `SolidPing: ${openIncidents} open incident(s), ${failing} failing check(s)`;

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{ source: ok ? Icon.CheckCircle : Icon.ExclamationMark, tintColor: tint }}
      title={openIncidents > 0 ? String(openIncidents) : undefined}
      tooltip={tooltip}
    >
      {error && (
        <MenuBarExtra.Section title="Error">
          <MenuBarExtra.Item title={error.message} icon={Icon.Warning} onAction={() => openExtensionPreferences()} />
        </MenuBarExtra.Section>
      )}
      {data && ok && (
        <MenuBarExtra.Item
          title={`All ${data.total} checks are up`}
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
        />
      )}
      {data && data.incidents.length > 0 && (
        <MenuBarExtra.Section title={`Active Incidents (${data.incidents.length})`}>
          {data.incidents.slice(0, 15).map((incident) => (
            <MenuBarExtra.Item
              key={incident.uid}
              icon={incidentIcon(incident)}
              title={incidentTitle(incident)}
              subtitle={incident.acknowledgedAt ? "acknowledged" : undefined}
              onAction={() => open(`${data.dashboardUrl}/incidents/${incident.uid}`)}
              alternate={
                <MenuBarExtra.Item
                  title={`Copy Link: ${incidentTitle(incident)}`}
                  icon={Icon.Clipboard}
                  onAction={() => Clipboard.copy(`${data.dashboardUrl}/incidents/${incident.uid}`)}
                />
              }
            />
          ))}
        </MenuBarExtra.Section>
      )}
      {data && data.failing.length > 0 && (
        <MenuBarExtra.Section title={`Failing Checks (${data.failing.length})`}>
          {data.failing.slice(0, 15).map((check) => (
            <MenuBarExtra.Item
              key={check.uid}
              icon={checkStatusIcon(check)}
              title={check.name}
              onAction={() => open(`${data.dashboardUrl}/checks/${check.uid}`)}
            />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        {data && (
          <MenuBarExtra.Item
            title="Open Dashboard"
            icon={Icon.Globe}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={() => open(data.dashboardUrl)}
          />
        )}
        <MenuBarExtra.Item
          title="Search Checks"
          icon={Icon.MagnifyingGlass}
          onAction={() => openCommand("search-checks")}
        />
        <MenuBarExtra.Item
          title="Active Incidents"
          icon={Icon.ExclamationMark}
          onAction={() => openCommand("active-incidents")}
        />
        <MenuBarExtra.Item title="Preferences…" icon={Icon.Gear} onAction={() => openExtensionPreferences()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
