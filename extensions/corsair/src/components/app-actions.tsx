import { Action, Icon, Toast, open, showToast } from "@raycast/api";

import { appName } from "../lib/apps";
import { connectLink } from "../lib/corsair";
import { showError } from "../lib/format";

/** Gets a fresh connect link from Corsair and opens it in the browser. */
export async function connectApp(id: string, onDone?: () => void) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Getting a link for ${appName(id)}` });
  try {
    const reply = await connectLink(id);
    if (reply.connect_url) {
      await open(reply.connect_url);
      toast.style = Toast.Style.Success;
      toast.title = `Finish connecting ${appName(id)} in your browser`;
      toast.message = "Come back and refresh when you're done.";
    } else if (reply.connected) {
      toast.style = Toast.Style.Success;
      toast.title = `${appName(id)} is ready`;
      toast.message = reply.message;
    } else {
      toast.style = Toast.Style.Failure;
      toast.title = `Couldn't connect ${appName(id)}`;
      toast.message = reply.message ?? reply.connect_blocked_by;
    }
    onDone?.();
  } catch (err) {
    toast.hide();
    await showError(err, `Couldn't connect ${appName(id)}`);
  }
}

export function ConnectAppAction({ id, title, onDone }: { id: string; title?: string; onDone?: () => void }) {
  return <Action title={title ?? `Connect ${appName(id)}`} icon={Icon.Plug} onAction={() => connectApp(id, onDone)} />;
}
