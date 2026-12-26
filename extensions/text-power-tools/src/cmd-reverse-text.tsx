import { runNoViewCommand } from "./components/executor";
import { reverseTextCommand } from "./lib/registry/case";

export default async function Command() {
  await runNoViewCommand(reverseTextCommand);
}
