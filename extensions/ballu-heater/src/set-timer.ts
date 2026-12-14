import type { LaunchProps } from "@raycast/api";
import { TIMER_LABEL } from "./lib/dps";
import type { Timer } from "./lib/dps";
import { HeaterError } from "./lib/errors";
import { runAction } from "./lib/run-action";

const TIMERS = Object.keys(TIMER_LABEL) as Timer[];

export default async function Command(props: LaunchProps<{ arguments: Arguments.SetTimer }>) {
  await runAction({
    progress: "Setting timer…",
    failureTitle: "Couldn't Set Timer",
    run: (heater) => {
      const timer = TIMERS.find((t) => t === props.arguments.timer);
      if (!timer) throw new HeaterError("invalid-input");
      return heater.setTimer(timer);
    },
    success: ({ state }) => (state.timer === "cancel" ? "Timer off" : `Timer: ${TIMER_LABEL[state.timer]}`),
  });
}
