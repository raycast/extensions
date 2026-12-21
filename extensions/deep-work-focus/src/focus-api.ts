import { environment, type LaunchProps } from "@raycast/api";
import { callbackLaunchCommand } from "raycast-cross-extension";
import { handleApiRequest } from "./lib/api.ts";
import type { ApiContext } from "./lib/types.ts";
import { drainLocalEventsSilently, getExtensionPrefs, refreshMenuBar } from "./ui/raycast.ts";

export default async function FocusApiCommand(props: LaunchProps<{ launchContext?: ApiContext }>) {
  // Always drain local pending events first (daemon wakes focus-api with no payload)
  const drained = await drainLocalEventsSilently();

  if (props.launchContext === undefined) {
    if (drained && drained.eventsProcessed > 0) {
      await refreshMenuBar();
    }
    return;
  }

  const prefs = getExtensionPrefs();
  const result = await handleApiRequest(props.launchContext, environment.supportPath, prefs, {
    deliverCallback: async (options, res) => {
      await callbackLaunchCommand(options, { result: res });
    },
  });

  // Drain any newly emitted events and refresh menu bar if a mutation succeeded
  if (result.ok && props.launchContext.action !== "status") {
    await drainLocalEventsSilently();
    await refreshMenuBar();
  }
}
