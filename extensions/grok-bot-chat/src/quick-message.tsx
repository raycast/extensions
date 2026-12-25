import { LaunchProps, showToast, Toast } from "@raycast/api";
import { primaryWebhookFromPreferences, readPreferences } from "./lib/catalog";
import { performQuickPlan } from "./lib/perform";
import { planQuickMessage } from "./lib/quick-plan";

type QuickMessageArguments = {
  message: string;
};

export default async function Command(props: LaunchProps<{ arguments: QuickMessageArguments }>) {
  try {
    const plan = planQuickMessage({
      message: props.arguments.message ?? "",
      primaryWebhook: primaryWebhookFromPreferences(readPreferences()),
    });
    await performQuickPlan(plan);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't send the message",
      message: "Nothing was sent.",
    });
  }
}
