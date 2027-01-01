import type { LaunchProps } from "@raycast/api";
import { runAction } from "./lib/run-action";
import { convert, formatTemp } from "./lib/temperature";

export default async function Command(props: LaunchProps<{ arguments: Arguments.SetTemperature }>) {
  await runAction({
    progress: "Setting temperature…",
    failureTitle: "Couldn't Set Temperature",
    run: (heater) => heater.setTemperature(props.arguments.temperature),
    success: ({ state }, heater) => {
      const unit = heater.displayUnit(state);
      return `Set to ${formatTemp(convert(state.target, state.unit, unit), unit)}`;
    },
  });
}
