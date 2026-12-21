import { showHUD } from "@raycast/api";
import { openInApp } from "./run";

export default async function Command() {
  const problem = await openInApp("disk", "1.1.0");
  if (problem) await showHUD(problem);
}
