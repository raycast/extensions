import { Clipboard, LaunchProps, open, showHUD } from "@raycast/api";
import { APP_ORIGIN } from "./lib/config";
import { launchText } from "./lib/launch";

// Opens a new ChatAcademia academic chat. The question goes to the clipboard,
// ready to paste, because the web app does not take a prefilled question yet.
export default async function AskChatAcademia(props: LaunchProps<{ arguments: Arguments.AskChatacademia }>) {
  const question = (props.arguments.question || launchText(props.fallbackText, "Ask ChatAcademia") || "").trim();
  if (question) await Clipboard.copy(question);
  await open(`${APP_ORIGIN}/academic-chat`);
  await showHUD(question ? "Question copied: paste it into ChatAcademia" : "Opening ChatAcademia");
}
