import { LaunchProps, getPreferenceValues } from "@raycast/api";
import { createRaycastHandoffEnvironment } from "./adapters/raycast-adapters";
import { parseExtensionConfig } from "./lib/config";
import { handoffToLokii } from "./lib/lokii-handoff";

export default async function OpenInLokiiCommand(
  props: LaunchProps<{ arguments: Arguments.OpenInLokii }>,
) {
  const config = parseExtensionConfig(
    getPreferenceValues<Preferences.OpenInLokii>(),
  );
  const query = (props.arguments.query || props.fallbackText || "").trim();

  await handoffToLokii(
    {
      q: query.length > 0 ? query : undefined,
      window: config.defaultWindow,
    },
    createRaycastHandoffEnvironment(),
    { checkInstalled: true },
  );
}
