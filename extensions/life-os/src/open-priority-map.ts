import { open } from "@raycast/api";
import { SITE } from "./places";

export default async function OpenPriorityMap() {
  await open(`${SITE}/prioritymap`);
}
