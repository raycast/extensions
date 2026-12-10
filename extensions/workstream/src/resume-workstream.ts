import {
  getPreferenceValues,
  launchCommand,
  LaunchType,
  showHUD,
} from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { lastVisit, launchStream } from "./launch.ts";
import { MissingCliError, WorkstreamError } from "./workstream.ts";
import type { Settings } from "./workstream.ts";

export default async function ResumeWorkstream({
  launchContext,
}: LaunchProps<{ launchContext: { stream?: string } }>) {
  const settings = getPreferenceValues<Settings>();
  const named = launchContext?.stream?.trim();
  const previous = named ? undefined : lastVisit(settings);
  const name = named || previous?.name;

  try {
    if (name) {
      try {
        await launchStream(
          settings,
          name,
          previous?.launcher ?? { editor: settings.editor ?? "vscode" },
        );
        return;
      } catch (error) {
        if (
          !(error instanceof MissingCliError) &&
          (named ||
            !(error instanceof WorkstreamError) ||
            error.code !== "NOT_FOUND")
        ) {
          throw error;
        }
      }
    }
    await launchCommand({
      name: "list-workstreams",
      type: LaunchType.UserInitiated,
    });
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : String(error));
  }
}
