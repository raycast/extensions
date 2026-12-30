import { toggleBooleanSetting } from "./lib/toggle-setting";

export default async function ToggleShieldsUp() {
  await toggleBooleanSetting({
    name: "shields-up",
    readingTitle: "Reading Shields Up setting",
    enablingTitle: "Enabling Shields Up",
    disablingTitle: "Disabling Shields Up",
    enabledTitle: "Shields Up enabled",
    disabledTitle: "Shields Up disabled",
    failureTitle: "Failed to toggle Shields Up",
  });
}
