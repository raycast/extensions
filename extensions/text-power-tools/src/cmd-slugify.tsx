import { runNoViewCommand } from "./components/executor";
import { slugifyCommand } from "./lib/registry/case";

export default async function Command() {
  await runNoViewCommand(slugifyCommand);
}
