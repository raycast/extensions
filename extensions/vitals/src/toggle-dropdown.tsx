import { closeMainWindow, open } from "@raycast/api";

export default async function ToggleDropdown() {
  await closeMainWindow();
  await open("vitals://dropdown");
}
