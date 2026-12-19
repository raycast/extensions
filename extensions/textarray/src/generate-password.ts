/** One-click generator: runs password-generator on its saved options and delivers the output. */
import { runGenerator } from "./lib";

export default function Command() {
  return runGenerator("password-generator");
}
