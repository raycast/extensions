import type { LaunchProps } from "@raycast/api";
import { withBird } from "./runtime/auth";
import { Messages } from "./runtime/messages";

export default withBird(function BrowseMessages(
  props: LaunchProps<{ launchContext?: { channel?: string; workspaceId?: string; workspaceName?: string } }>,
) {
  return <Messages launchContext={props.launchContext} />;
});
