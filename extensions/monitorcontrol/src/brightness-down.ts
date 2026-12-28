import { runStepCommand } from "./lib/feedback";

export default async function Command() {
  await runStepCommand("brightnessDown");
}
