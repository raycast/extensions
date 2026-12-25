import { launchCleanShot } from "./utils";

export default async function Command() {
  await launchCleanShot("restore-recently-closed");
}
