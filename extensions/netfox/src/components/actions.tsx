import { Action, getPreferenceValues, Icon, Keyboard, open, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ssh, sshUser, webPage, webPages, WebPage } from "../lib/address";
import { openNetfox } from "../lib/netfox";

export const OpenNetfoxAction = () => (
  <Action
    title="Open Netfox"
    icon={Icon.AppWindow}
    onAction={() => openNetfox().catch((error) => showFailureToast(error, { title: "Could not open Netfox" }))}
    shortcut={Keyboard.Shortcut.Common.Open}
  />
);

export const RefreshAction = (props: { title?: string; onRefresh: () => void }) => (
  <Action
    title={props.title ?? "Refresh"}
    icon={Icon.ArrowClockwise}
    onAction={props.onRefresh}
    shortcut={Keyboard.Shortcut.Common.Refresh}
  />
);

/**
 * The pages a device may answer with. One whose ports were never scanned may have a page or not:
 * the plain address is offered, and the title says it is a try. A scanned one with no web port
 * open has none, and nothing is offered.
 */
export function WebPageActions(props: { address: string | null; openPorts: number[] | null }) {
  const pages: WebPage[] | null = webPages(props.address, props.openPorts);
  if (pages === null) {
    const url = webPage(props.address, 80);
    return url && <Action.OpenInBrowser title="Try Its Web Page" url={url} />;
  }
  return (
    <>
      {pages.map(({ port, url }, index) => (
        <Action.OpenInBrowser
          key={port}
          title={index === 0 ? "Open Web Page" : `Open Web Page on Port ${port}`}
          url={url}
        />
      ))}
    </>
  );
}

/** `ssh` through the Mac's own handler of `ssh:` links, and the command to paste in another terminal. */
export function SshActions(props: { address: string | null }) {
  const { sshUser: preferred } = getPreferenceValues<Preferences>();
  const target = ssh(props.address, preferred);
  if (!target) return null;
  const connect = async () => {
    try {
      await open(target.url);
    } catch (error) {
      await showFailureToast(error, { title: "Could not open an SSH session" });
    }
  };
  // neither goes ahead without the user the person asked for
  const refuse = () =>
    showFailureToast("Use letters, digits, dots, dashes and underscores.", {
      title: "The SSH user in the preferences is not a user name",
      primaryAction: { title: "Open Preferences", onAction: () => openExtensionPreferences() },
    });
  const isRefused = !!preferred?.trim() && !sshUser(preferred);
  return (
    <>
      <Action
        title="Connect with SSH"
        icon={Icon.Terminal}
        onAction={isRefused ? refuse : connect}
        shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
      />
      {isRefused ? (
        <Action title="Copy SSH Command" icon={Icon.Clipboard} onAction={refuse} />
      ) : (
        <Action.CopyToClipboard title="Copy SSH Command" content={target.command} />
      )}
    </>
  );
}

/** Port 22 found open, or never looked for. On a scanned device without it, `ssh` would only fail. */
export const mayAnswerSsh = (openPorts: number[] | null) => openPorts === null || openPorts.includes(22);
