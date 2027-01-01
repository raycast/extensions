import { Action, ActionPanel, Icon, LaunchType, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { readSelection } from "./selection";
import { Feature, FEATURES, ProjectSelection, dashboardUrl } from "./types";
export function useProjectWidget<T>(
  feature: Feature,
  loader: (selection: ProjectSelection, force?: boolean) => Promise<T>,
) {
  const state = usePromise(
    async () => {
      let selection: ProjectSelection | undefined;
      try {
        selection = await readSelection(feature);
        return { selection, result: selection ? await loader(selection) : undefined, message: undefined };
      } catch (error) {
        return { selection, result: undefined, message: error instanceof Error ? error.message : "Data unavailable" };
      }
    },
    [],
    {
      onError: () => {
        /* Setup and errors are displayed inside the widget. */
      },
    },
  );
  useEffect(() => {
    const timer = setInterval(() => void state.revalidate(), 60_000);
    return () => clearInterval(timer);
  }, [state.revalidate]);
  const refresh = async () => {
    await state.mutate(
      (async () => {
        const selection = await readSelection(feature);
        try {
          return { selection, result: selection ? await loader(selection, true) : undefined, message: undefined };
        } catch (error) {
          return { selection, result: undefined, message: error instanceof Error ? error.message : "Data unavailable" };
        }
      })(),
    );
  };
  return {
    ...state,
    revalidate: refresh,
    selection: state.data?.selection,
    result: state.data?.result,
    message: state.data?.message,
  };
}
export function WidgetActions({
  feature,
  selection,
  refresh,
}: {
  feature: Feature;
  selection?: ProjectSelection;
  refresh: () => Promise<unknown>;
}) {
  return (
    <ActionPanel>
      {selection && <Action.OpenInBrowser title="Open in Vercel" url={dashboardUrl(feature, selection)} />}
      <Action
        title={selection ? "Open Command / Change Project" : "Choose Project"}
        icon={Icon.Folder}
        onAction={() => launchCommand({ name: FEATURES[feature].command, type: LaunchType.UserInitiated })}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={async () => {
          await refresh();
        }}
      />
    </ActionPanel>
  );
}
