import { runAction } from "./lib/run-action";

export default async function Command() {
  await runAction({
    progress: "Toggling child lock…",
    failureTitle: "Couldn't Toggle Child Lock",
    run: async (heater) => heater.setLock(!(await heater.getState()).lock),
    success: ({ state }) => (state.lock ? "Child lock on" : "Child lock off"),
  });
}
