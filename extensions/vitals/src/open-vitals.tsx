import { closeMainWindow, open } from "@raycast/api";

export default async function OpenVitals() {
  await closeMainWindow();
  await open("vitals://open");
}
