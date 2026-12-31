import { runControl } from "./lib/paneru";

export default async function Command() {
  await runControl("desktop-create-focus");
}
