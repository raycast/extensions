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

type StatusSource = "checks" | "incidents";

interface Summary {
  dashboardUrl: string;
  incidents: Incident[];
  failing: Check[];
  total: number;
}

interface Status {
  ok: boolean;
  tint: Color;
  tooltip: string;
  // First line of the menu; undefined to show none.
  summary?: string;
}

// Raycast runs this command every 30s (the manifest interval); the "Refresh Every"
// preference decides which of these background runs actually call the API.
const cache = new Cache();
// One timestamp per source: each source has its own cached result, so switching the
// preference must not skip the first fetch of the other one.
const lastFetchKey = (source: StatusSource) => `menu-bar-last-fetch-${source}`;
// Background runs do not land exactly on the interval: without this margin, a 1 minute
// period would only refresh every 90s.
const MARGIN_MS = 10_000;

function refreshDue(source: StatusSource): boolean {
  if (environment.launchType === LaunchType.UserInitiated) return true;
  const periodMs = Number(getPreferenceValues<Preferences.MenuBar>().refreshInterval || 60) * 1000;
  const last = Number(cache.get(lastFetchKey(source)) ?? 0);
  return Date.now() - last >= periodMs - MARGIN_MS;
}

async function loadSummary(source: StatusSource): Promise<Summary> {
  const client = getClient();
  // In incidents mode the checks are not needed: skip the (paginated) check list.
  const [dashboardUrl, incidents, checks] = await Promise.all([
    client.dashboardUrl(),
    client.listIncidents("active"),
    source === "checks" ? client.listChecks() : Promise.resolve([]),
  ]);
  cache.set(lastFetchKey(source), String(Date.now()));
  return { dashboardUrl, incidents, failing: checks.filter(isFailing), total: checks.filter((c) => c.enabled).length };
}

function checksStatus(data: Summary | undefined): Status {
  const openIncidents = data?.incidents.length ?? 0;
  const failing = data?.failing.length ?? 0;
  const ok = openIncidents === 0 && failing === 0;
  return {
    ok,
    tint: openIncidents > 0 ? Color.Red : failing > 0 ? Color.Orange : Color.Green,
    tooltip: ok
      ? `SolidPing: all ${data?.total ?? 0} checks are up`
      : `SolidPing: ${openIncidents} open incident(s), ${failing} failing check(s)`,
    summary: ok ? `All ${data?.total ?? 0} checks are up` : undefined,
  };
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function incidentsStatus(data: Summary | undefined): Status {
  const openIncidents = data?.incidents.length ?? 0;
  const unacknowledged = data?.incidents.filter((i) => !i.acknowledgedAt).length ?? 0;
  const ok = openIncidents === 0;
  return {
    ok,
    tint: unacknowledged > 0 ? Color.Red : openIncidents > 0 ? Color.Orange : Color.Green,
    tooltip: ok
      ? "SolidPing: no incidents"
      : `SolidPing: ${plural(openIncidents, "incident")}, ${unacknowledged} not acknowledged`,
    summary: ok
      ? "No incidents"
      : unacknowledged > 0
        ? `${plural(openIncidents, "incident")}, ${unacknowledged} not acknowledged`
        : `${plural(openIncidents, "incident")}, all acknowledged`,
  };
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
  const source: StatusSource =
    getPreferenceValues<Preferences.MenuBar>().statusSource === "incidents" ? "incidents" : "checks";
  const [due] = useState(() => refreshDue(source));
  // The source is an argument so that switching it does not show the other mode's cached data.
  const { data, isLoading, error } = useCachedPromise(loadSummary, [source], {
    keepPreviousData: true,
    execute: due,
  });

  const openIncidents = data?.incidents.length ?? 0;
  const status = source === "incidents" ? incidentsStatus(data) : checksStatus(data);
  // No data yet (first load) must not read as "all good".
  const ok = !error && data !== undefined && status.ok;
  const tint = error || data === undefined ? Color.SecondaryText : status.tint;
  const tooltip = error ? `SolidPing: ${error.message}` : status.tooltip;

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
      {data && !error && status.summary && (
        <MenuBarExtra.Item
          title={status.summary}
          icon={{ source: status.ok ? Icon.CheckCircle : Icon.ExclamationMark, tintColor: status.tint }}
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
