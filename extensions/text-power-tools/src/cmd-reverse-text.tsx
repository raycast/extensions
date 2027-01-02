import { runNoViewCommand } from "./components/executor";
import { reverseTextCommand } from "./lib/registry/case/reverseText";

export default async function Command() {
  await runNoViewCommand(reverseTextCommand);
}
