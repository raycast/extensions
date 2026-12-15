import {
  Action,
  ActionPanel,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { resetService } from "./api";
import { LinkView } from "./components/LinkView";
import { RelinkAction } from "./components/RelinkAction";
import { homedir } from "node:os";
import { tildePath } from "./lib/text.ts";
import { CONFIG_PATH } from "./signal/config.ts";
import { checkSetup, firstOpenStep, INSTALL_COMMAND, installSignalCli, writeConfig } from "./signal/setup.ts";

const ok = { source: Icon.CheckCircle, tintColor: Color.Green };
const missing = { source: Icon.XMarkCircle, tintColor: Color.Red };
const todo = { source: Icon.Circle, tintColor: Color.SecondaryText };
const launch = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });

export default function Command() {
  const { data: c, isLoading, revalidate } = usePromise(() => checkSetup());

  async function install(brew: string) {
    const confirmed = await confirmAlert({
      title: "Install signal-cli?",
      message: `Runs "${INSTALL_COMMAND}". This can take a minute.`,
      primaryAction: { title: "Install" },
    });
    if (!confirmed) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Installing signal-cli…" });
    try {
      await installSignalCli(brew, (line) => (toast.message = line.slice(0, 120)));
      toast.style = Toast.Style.Success;
      toast.title = "signal-cli installed";
      toast.message = undefined;
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Installing signal-cli failed";
      toast.message = (err as Error).message;
    }
    revalidate();
  }

  async function adopt(account: string, signalCli: string) {
    writeConfig({ account, signalCli });
    resetService();
    await showToast({ style: Toast.Style.Success, title: `Using ${account}` });
    revalidate();
  }

  const reload = (
    <Action
      title="Check Again"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );
  const cliReady = !!c?.version;
  // Select the first step that still needs attention.
  const firstOpen = c ? firstOpenStep(c) : undefined;

  return (
    <List isLoading={isLoading} isShowingDetail selectedItemId={firstOpen} searchBarPlaceholder="Filter steps">
      {c && (
        <>
          <List.Item
            id="brew"
            title="Homebrew"
            icon={c.brew ? ok : c.signalCli ? todo : missing}
            accessories={[{ text: c.brew ? "Installed" : c.signalCli ? "Not needed" : "Missing" }]}
            detail={
              <List.Item.Detail
                markdown={
                  "# Homebrew\n\nUsed to install signal-cli.\n\n" +
                  (c.brew
                    ? `Found at \`${c.brew}\`.`
                    : "Not found. Install it from [brew.sh](https://brew.sh), or install signal-cli another way and set its path in `config.json`.")
                }
              />
            }
            actions={
              <ActionPanel>
                {!c.brew && <Action.OpenInBrowser title="Open Homebrew Website" url="https://brew.sh" />}
                {reload}
              </ActionPanel>
            }
          />
          <List.Item
            id="signal-cli"
            title="signal-cli"
            icon={c.signalCli ? ok : missing}
            accessories={[{ text: c.signalCli ? "Installed" : "Missing" }]}
            detail={
              <List.Item.Detail
                markdown={
                  "# signal-cli\n\nThe open-source Signal client this extension uses. It runs only while Raycast needs it " +
                  "(sending, or pulling new messages) and acts as a linked device of your phone, like Signal Desktop.\n\n" +
                  (c.signalCli
                    ? `Found at \`${c.signalCli}\`.`
                    : `Not found. Install it with:\n\n\`\`\`\n${INSTALL_COMMAND}\n\`\`\``)
                }
              />
            }
            actions={
              <ActionPanel>
                {!c.signalCli && c.brew && (
                  <Action title="Install with Homebrew" icon={Icon.Download} onAction={() => install(c.brew!)} />
                )}
                {!c.signalCli && <Action.CopyToClipboard title="Copy Install Command" content={INSTALL_COMMAND} />}
                {reload}
              </ActionPanel>
            }
          />
          <List.Item
            id="runs"
            title="signal-cli Works"
            icon={cliReady ? ok : c.versionError ? missing : todo}
            accessories={[{ text: c.version ? `Version ${c.version}` : c.versionError ? "Error" : "Waiting" }]}
            detail={
              <List.Item.Detail
                markdown={
                  "# signal-cli works\n\n" +
                  (c.version
                    ? `signal-cli ${c.version} starts correctly.`
                    : c.versionError
                      ? `signal-cli did not start:\n\n\`\`\`\n${c.versionError}\n\`\`\`\n\nTry \`brew reinstall signal-cli\`.`
                      : "Install signal-cli first.")
                }
              />
            }
            actions={<ActionPanel>{reload}</ActionPanel>}
          />
          <List.Item
            id="account"
            title="Signal Account"
            icon={c.configured ? ok : todo}
            accessories={[{ text: c.configured ?? (c.accounts.length > 0 ? "Found, not in use" : "Not linked") }]}
            detail={
              <List.Item.Detail
                markdown={
                  "# Signal account\n\n" +
                  (c.configured
                    ? `This Mac is linked to **${c.configured}**. You're all set.`
                    : c.accounts.length > 0
                      ? `signal-cli is already linked to ${c.accounts.map((a) => `**${a}**`).join(", ")}. ` +
                        "Use it, or link again with a new QR code."
                      : cliReady
                        ? "Link this Mac as a device of your Signal account: press ⏎ and scan the QR code with " +
                          "Signal on your phone (Settings → Linked devices).\n\n" +
                          "Only messages that arrive after linking are available here."
                        : "Finish the steps above first.") +
                  `\n\nConfig: \`${tildePath(CONFIG_PATH, homedir())}\``
                }
              />
            }
            actions={
              cliReady ? (
                <ActionPanel>
                  {c.configured && (
                    <>
                      <Action title="Open Conversations" icon={Icon.SpeechBubble} onAction={launch("conversations")} />
                      <Action
                        title="Enable Menu Bar Unread Count"
                        icon={Icon.AppWindowList}
                        onAction={launch("unread-menu-bar")}
                      />
                    </>
                  )}
                  {!c.configured &&
                    c.accounts.map((a) => (
                      <Action key={a} title={`Use ${a}`} icon={Icon.Person} onAction={() => adopt(a, c.signalCli!)} />
                    ))}
                  {!c.configured && c.accounts.length === 0 ? (
                    <Action.Push
                      title="Link This Mac"
                      icon={Icon.Mobile}
                      target={<LinkView signalCli={c.signalCli!} onLinked={revalidate} />}
                    />
                  ) : (
                    <RelinkAction signalCli={c.signalCli!} onLinked={revalidate} />
                  )}
                  {reload}
                </ActionPanel>
              ) : (
                <ActionPanel>{reload}</ActionPanel>
              )
            }
          />
        </>
      )}
    </List>
  );
}
