import { showHUD } from "@raycast/api";
import { openInApp } from "./run";

export default async function Command() {
  const problem = await openInApp("history", "0.6.0");
  if (problem) await showHUD(problem);
}
