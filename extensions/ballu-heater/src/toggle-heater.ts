import { runAction } from "./lib/run-action";

export default async function Command() {
  await runAction({
    progress: "Toggling heater…",
    failureTitle: "Couldn't Toggle Heater",
    run: async (heater) => heater.setPower(!(await heater.getState()).power),
    success: ({ state }) => (state.power ? "Heater on" : "Heater off"),
  });
}
