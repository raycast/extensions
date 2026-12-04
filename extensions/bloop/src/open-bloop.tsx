import { closeMainWindow } from "@raycast/api";
import * as bloop from "./lib/bloop";

export default async function OpenBloop() {
  await closeMainWindow();
  await bloop.openBloop();
}
