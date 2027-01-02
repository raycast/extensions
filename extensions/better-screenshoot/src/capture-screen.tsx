import { runInApp } from "./utils";

export default async function Command() {
  await runInApp("capture-screen");
}
