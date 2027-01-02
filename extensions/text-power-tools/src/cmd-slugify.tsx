import { runNoViewCommand } from "./components/executor";
import { slugifyCommand } from "./lib/registry/case/slugify";

export default async function Command() {
  await runNoViewCommand(slugifyCommand);
}
