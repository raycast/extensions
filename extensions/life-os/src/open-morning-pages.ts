import { open } from "@raycast/api";
import { SITE } from "./places";

export default async function OpenMorningPages() {
  await open(`${SITE}/morningpages`);
}
