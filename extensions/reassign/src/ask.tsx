import type { LaunchProps } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { AskForm } from "./components/ask-form";
import { AskPreview } from "./components/ask-preview";
import { MAX_COMMAND_INPUT } from "./lib/wire";
import { reassignProvider } from "./lib/oauth";

// raycast-env.d.ts gets Arguments.Ask only after "ray build", so the type is local.
type AskArguments = { text?: string };

function Command(props: LaunchProps<{ arguments: AskArguments }>) {
  const text = props.arguments?.text?.trim() ?? "";
  // No date: the server then uses the day of the account, not the day of this device.
  // A text over the server limit opens the form, which says so on submit.
  if (text && text.length <= MAX_COMMAND_INPUT) return <AskPreview request={{ input: text, mode: "line" }} />;
  return <AskForm text={text || undefined} />;
}

export default withAccessToken(reassignProvider)(Command);
