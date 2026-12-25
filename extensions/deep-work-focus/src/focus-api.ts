import { environment, showHUD, type LaunchProps } from "@raycast/api";
import { callbackLaunchCommand } from "raycast-cross-extension";
import { handleApiRequest } from "./lib/api.ts";
import type { ApiContext } from "./lib/types.ts";
import { runWithHUD, drainLocalEventsSilently, getExtensionPrefs, refreshMenuBar } from "./ui/raycast.ts";

export default async function FocusApiCommand(props: LaunchProps<{ launchContext?: ApiContext }>) {
  await runWithHUD(async () => {
    // Always drain local pending events first (daemon wakes focus-api with no payload)
    const drained = await drainLocalEventsSilently();

    if (props.launchContext === undefined) {
      if (drained && drained.eventsProcessed > 0) {
        await refreshMenuBar();
      }
      return;
    }

    const result = await handleApiRequest(props.launchContext, environment.supportPath, getExtensionPrefs, {
      deliverCallback: async (options, res) => {
        await runWithHUD(async () => {
          await callbackLaunchCommand(options, { result: res });
        });
      },
    });

    if (!result.ok) await showHUD(`Focus API: ${result.error}`);

    // Drain any newly emitted events and refresh menu bar if a mutation succeeded
    if (result.ok && props.launchContext.action !== "status") {
      await drainLocalEventsSilently();
      await refreshMenuBar();
    }
  });
}
