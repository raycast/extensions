import { closeMainWindow } from "@raycast/api";
import { callApi, ensureInstalled } from "./linkerbell";

export default async function Command() {
  if (!(await ensureInstalled())) return;
  await closeMainWindow();
  await callApi("settings");
}
