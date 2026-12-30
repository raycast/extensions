import { launchCleanShot } from "./utils";

export default async function Command() {
  await launchCleanShot("open-from-clipboard");
}
