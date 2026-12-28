import { open } from "@raycast/api";
import { withTrawler } from "./trawler";

export default async function Command() {
  await withTrawler((trawler) => open(trawler.path));
}
