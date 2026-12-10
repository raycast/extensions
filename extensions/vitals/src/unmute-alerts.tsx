import { quick } from "./lib/quick";

export default async function UnmuteAlerts() {
  await quick(["unmute"], "Vitals' alerts are back on", "Couldn't turn Vitals' alerts back on");
}
