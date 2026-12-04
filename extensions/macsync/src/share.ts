import { showHUD } from "@raycast/api";
import { openInApp } from "./run";

export default async function Command() {
  const problem = await openInApp("share", "0.8.0");
  if (problem) await showHUD(problem);
}
