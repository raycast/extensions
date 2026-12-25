import { runNoViewCommand } from "./components/executor";
import { clearFilterHistoryCommand } from "./lib/registry/filter";

export default async function Command() {
  await runNoViewCommand(clearFilterHistoryCommand);
}
