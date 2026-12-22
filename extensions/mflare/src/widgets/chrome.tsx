import { Action, ActionPanel, Icon, launchCommand, LaunchType, openExtensionPreferences } from "@raycast/api";
import { openMFlare, type MFlarePage } from "../mflare";
import type { WidgetProblem } from "./present";

// A widget run can't open a toast or a setup view. The commands show their own error, so this read stays quiet too.
export const QUIET = { onError: () => undefined };

type Recovery = {
  title: string;
  icon: Icon;
  run: () => void;
};

export function cardActions(options: {
  command: "usage" | "workers" | "analytics";
  title: string;
  onRefresh: () => void;
  page?: MFlarePage;
  problem?: WidgetProblem;
}) {
  const recovery = recoveryFor(options.problem);
  const openCommand = (
    <Action
      title={options.title}
      icon={Icon.AppWindowList}
      onAction={() => launchCommand({ name: options.command, type: LaunchType.UserInitiated })}
    />
  );
  const needsIntegrations =
    options.problem?.kind === "noConnection" ||
    options.problem?.kind === "badConnection" ||
    options.problem?.kind === "unauthorized";

  return (
    <ActionPanel>
      {recovery ? <Action title={recovery.title} icon={recovery.icon} onAction={recovery.run} /> : openCommand}
      {recovery ? openCommand : null}
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={options.onRefresh} />
      {!recovery ? (
        <Action
          title={needsIntegrations ? "Open MFlare Integrations" : "Open in MFlare"}
          icon={Icon.AppWindow}
          onAction={() => void openMFlare(needsIntegrations ? { page: "integrations" } : options.page)}
        />
      ) : null}
    </ActionPanel>
  );
}

function recoveryFor(problem?: WidgetProblem): Recovery | undefined {
  if (!problem) return undefined;
  switch (problem.kind) {
    case "needsPro":
      return {
        title: "Open MFlare License",
        icon: Icon.AppWindow,
        run: () => void openMFlare({ page: "license" }),
      };
    case "offline":
      return {
        title: "Open MFlare Integrations",
        icon: Icon.AppWindow,
        run: () => void openMFlare({ page: "integrations" }),
      };
    case "config":
      return {
        title: "Configure Widget",
        icon: Icon.Gear,
        run: () => void openExtensionPreferences(),
      };
    case "noAccounts":
      return {
        title: "Open MFlare",
        icon: Icon.AppWindow,
        run: () => void openMFlare(),
      };
    default:
      return undefined;
  }
}
