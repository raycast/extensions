import { toggleBooleanSetting } from "./lib/toggle-setting";

export default async function ToggleShieldsUp() {
  await toggleBooleanSetting({ name: "shields-up", label: "Shields Up" });
}
