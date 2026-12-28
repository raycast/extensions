import { runControl } from "./lib/paneru";

export default async function Command() {
  await runControl("window-virtualfocus-north");
}
