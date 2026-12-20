import { useEffect } from "react";
import { LaunchProps } from "@raycast/api";
import { settleOnStart } from "./lib/jobs/env.js";
import { isValidUrl, normalizeUrl } from "./utils.js";
import { ChatHome } from "./views/chat-home.js";
import { LinkChat } from "./views/link-chat.js";

type ChatLaunchContext = { url?: string };

export default function Command(props: LaunchProps<{ arguments: Arguments.ChatLink }>) {
  // Downloads that finished while no command was open: recorded and counted now, without holding up the view.
  useEffect(() => {
    void settleOnStart();
  }, []);
  const context = props.launchContext as ChatLaunchContext | undefined;
  const url = (props.arguments.url?.trim() || context?.url?.trim()) ?? "";
  // Normalized, so Open Link and the saved chat get a real URL even for `youtube.com/…`.
  if (isValidUrl(url)) return <LinkChat url={normalizeUrl(url)} root />;
  return <ChatHome initialText={url} />;
}
