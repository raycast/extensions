import type { LaunchProps } from "@raycast/api";
import { withBird } from "./runtime/auth";
import { Messages } from "./runtime/messages";

export default withBird(function Templates(
  props: LaunchProps<{ launchContext?: { channel?: string; workspaceId?: string; workspaceName?: string } }>,
) {
  return <Messages templates launchContext={props.launchContext} />;
});
