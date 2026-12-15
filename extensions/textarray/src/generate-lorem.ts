/** One-click generator: runs lorem-ipsum on its saved options and delivers the output. */
import { runGenerator } from "./lib";

export default function Command() {
  return runGenerator("lorem-ipsum");
}
