import type { LaunchProps } from "@raycast/api";
import { LEVEL_LABEL } from "./lib/dps";
import type { Level } from "./lib/dps";
import { HeaterError } from "./lib/errors";
import { runAction } from "./lib/run-action";

const LEVELS = Object.keys(LEVEL_LABEL) as Level[];

export default async function Command(props: LaunchProps<{ arguments: Arguments.SetPowerLevel }>) {
  await runAction({
    progress: "Setting power level…",
    failureTitle: "Couldn't Set Power Level",
    run: (heater) => {
      const level = LEVELS.find((l) => l === props.arguments.level);
      if (!level) throw new HeaterError("invalid-input");
      return heater.setLevel(level);
    },
    success: ({ state }) => `Power level: ${LEVEL_LABEL[state.level]}`,
  });
}
