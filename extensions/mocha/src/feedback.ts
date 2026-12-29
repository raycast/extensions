import { Problem } from "./tasks";
export function explain(error: unknown) {
  return error instanceof Problem
    ? error.message
    : "Couldn’t connect to Mocha. Try signing in again.";
}
