import { runNoViewCommand } from "./components/executor";
import { reverseLinesCommand } from "./lib/registry/sort";

export default async function Command() {
  await runNoViewCommand(reverseLinesCommand);
}
