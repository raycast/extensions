import { runNoViewCommand } from "./components/executor";
import { convertToJsonStringCommand } from "./lib/registry/encode";

export default async function Command() {
  await runNoViewCommand(convertToJsonStringCommand);
}
