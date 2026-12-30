import { runNoViewCommand } from "./components/executor";
import { shuffleLinesCommand } from "./lib/registry/sort/shuffleLines";

export default async function Command() {
  await runNoViewCommand(shuffleLinesCommand);
}
