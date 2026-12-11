import type { LaunchProps } from "@raycast/api";
import { watchStateAfterModeChange } from "./lib/config";
import { MODE_LABEL } from "./lib/dps";
import type { Mode } from "./lib/dps";
import { HeaterError } from "./lib/errors";
import { levelNote } from "./lib/level-watch";
import { runAction } from "./lib/run-action";

const MODES = Object.keys(MODE_LABEL) as Mode[];

export default async function Command(props: LaunchProps<{ arguments: Arguments.SetMode }>) {
  await runAction({
    progress: "Setting mode…",
    failureTitle: "Couldn't Set Mode",
    run: (heater) => {
      const mode = MODES.find((m) => m === props.arguments.mode);
      if (!mode) throw new HeaterError("invalid-input");
      return heater.setMode(mode);
    },
    success: ({ state }) => `Mode: ${MODE_LABEL[state.mode]}`,
    followUp: async ({ state }) => {
      const { state: latest } = await watchStateAfterModeChange(state);
      return latest && latest.level !== state.level ? levelNote(latest) : undefined;
    },
  });
}
