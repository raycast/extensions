import { runNoViewCommand } from "./components/executor";
import { latinizeCommand } from "./lib/registry/case";

export default async function Command() {
  await runNoViewCommand(latinizeCommand);
}
