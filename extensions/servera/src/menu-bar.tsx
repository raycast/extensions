import {
  Color,
  Icon,
  LaunchType,
  MenuBarExtra,
  getPreferenceValues,
  launchCommand,
  open,
  openCommandPreferences,
  showHUD,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { base, identity, listProjects } from "./lib/api";
import { dashboardUrl, environmentStatuses, type EnvironmentStatus } from "./lib/model";

export default function Command() {
  const { hideWhenFine } = getPreferenceValues<Preferences.MenuBar>();
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (identity: string) => {
      void identity; // only part of the cache's key
      return environmentStatuses(await listProjects());
    },
    [identity()],
    { onError: () => undefined }, // the menu says it: a toast every five minutes would only disturb
  );

  const count = (key: "down" | "lastFailed" | "deploying") => (data ?? []).reduce((sum, e) => sum + e[key], 0);
  const need = count("down") + count("lastFailed");
  const deploying = count("deploying");
  if (hideWhenFine && !error && !need && !deploying && !isLoading) return null;

  const tintColor = error ? Color.SecondaryText : need ? Color.Red : deploying ? Color.Orange : Color.PrimaryText;
  const words = error
    ? "Cannot check"
    : need
      ? need === 1
        ? "1 needs you"
        : `${need} need you`
      : deploying
        ? `${deploying} deploying`
        : data
          ? "All fine"
          : "Checking";
  return (
    <MenuBarExtra
      icon={{ source: "mark.svg", tintColor }}
      title={error ? undefined : need ? String(need) : undefined}
      tooltip={`Servera: ${words}`}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section title={words}>
        {error && <MenuBarExtra.Item icon={Icon.Warning} title={error.message} onAction={openCommandPreferences} />}
        {!error && data?.map((e) => <StatusItem key={e.environmentId} status={e} />)}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          icon={Icon.MagnifyingGlass}
          title="Search Services"
          onAction={() => show("search-services", "Search Services")}
        />
        <MenuBarExtra.Item
          icon={Icon.List}
          title="Recent Deployments"
          onAction={() => show("recent-deployments", "Recent Deployments")}
        />
        <MenuBarExtra.Item icon={Icon.Globe} title="Open Servera" onAction={() => open(base())} />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item icon={Icon.ArrowClockwise} title="Check Now" onAction={revalidate} />
        <MenuBarExtra.Item icon={Icon.Gear} title="Settings…" onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

async function show(name: string, title: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch {
    // A command that was turned off in Raycast's settings.
    await showHUD(`Cannot open ${title}. Turn it on in Raycast's settings.`);
  }
}

function StatusItem({ status }: { status: EnvironmentStatus }) {
  const { down, lastFailed, deploying } = status;
  const parts = [
    down && `${down} down`,
    lastFailed && `${lastFailed} failed to deploy`,
    deploying && `${deploying} deploying`,
  ].filter(Boolean);
  return (
    <MenuBarExtra.Item
      icon={{ source: Icon.CircleFilled, tintColor: down || lastFailed ? Color.Red : Color.Orange }}
      title={`${status.projectName} · ${status.environmentName}`}
      subtitle={parts.join(", ")}
      onAction={() => open(dashboardUrl(base(), status))}
    />
  );
}
