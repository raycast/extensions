import { runNoViewCommand } from "./components/executor";
import { reverseLinesCommand } from "./lib/registry/sort/reverseLines";

export default async function Command() {
  await runNoViewCommand(reverseLinesCommand);
}
