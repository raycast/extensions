import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { getHealth, listDevices, refreshContacts, renameDevice, sync, unlink, type LinkedDevice } from "./api";
import { RelinkAction } from "./components/RelinkAction";
import { homedir } from "node:os";
import { ago, day, tildePath, when } from "./lib/text.ts";
import { checkSignalCli, findBrew, runBrew, signalCliUpdate } from "./signal/setup.ts";
import { devicesMarkdown } from "./lib/devices.ts";
import { launch } from "./lib/launch";

/** Runs `fn` behind a progress toast. `fn` may return a message to show once it is done. */
async function withToast(title: string, fn: (toast: Toast) => Promise<string | void>): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: `${title}…` });
  try {
    const message = await fn(toast);
    toast.style = Toast.Style.Success;
    toast.title = `${title}: done`;
    toast.message = message || undefined;
    return true;
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = `${title} failed`;
    toast.message = (err as Error).message;
    return false;
  }
}

const KEEP_LABELS: Record<string, string> = {
  "0": "forever",
  "365": "1 year",
  "90": "90 days",
  "30": "30 days",
  "7": "7 days",
};

export default function Command() {
  const { data: h, isLoading, error, revalidate } = usePromise(getHealth);
  const cli = usePromise(() => checkSignalCli());
  const brew = findBrew();
  const update = usePromise(async () => (brew ? signalCliUpdate(brew) : undefined));
  const devices = useCachedPromise(listDevices, [], {
    execute: !!h,
    failureToastOptions: { title: "Could not list devices" },
  });
  const prefs = getPreferenceValues<Preferences>();

  const thisDevice = devices.data?.find((d) => d.isThisDevice);
  const notSetUp = error?.name === "NotSetUpError";

  async function upgrade() {
    if (!brew) return;
    const ok = await withToast("Upgrading signal-cli", async (toast) => {
      await runBrew(brew, ["upgrade", "signal-cli"], (line) => (toast.message = line.slice(0, 120)));
    });
    if (ok) {
      cli.revalidate();
      update.revalidate();
    }
  }

  const refreshActions = (
    <Action
      title="Reload"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => {
        revalidate();
        cli.revalidate();
        update.revalidate();
        devices.revalidate();
      }}
    />
  );
  const prefsAction = (
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
  );
  const prefsSummary = [
    `Read receipts ${prefs.sendReadReceipts ? "on" : "off"}`,
    `Attachments ${prefs.downloadAttachments ? "on" : "off"}`,
    `Keep ${KEEP_LABELS[prefs.keepMessages] ?? "forever"}`,
  ].join(" · ");

  return (
    <List isLoading={isLoading || cli.isLoading} isShowingDetail searchBarPlaceholder="Filter settings">
      <List.Section title="Account">
        {notSetUp && (
          <List.Item
            title="Not Set Up"
            icon={{ source: Icon.Warning, tintColor: Color.Orange }}
            detail={<List.Item.Detail markdown={`# Signal is not set up\n\n${error?.message ?? ""}`} />}
            actions={
              <ActionPanel>
                <Action title="Set up Signal" icon={Icon.Mobile} onAction={launch("setup")} />
                {refreshActions}
              </ActionPanel>
            }
          />
        )}
        {error && !notSetUp && (
          <List.Item
            title="Error"
            icon={{ source: Icon.Warning, tintColor: Color.Red }}
            detail={<List.Item.Detail markdown={`# Signal error\n\n${error.message}`} />}
            actions={<ActionPanel>{refreshActions}</ActionPanel>}
          />
        )}
        {h && (
          <>
            <List.Item
              title="Phone Number"
              icon={Icon.Phone}
              accessories={[{ text: h.account }]}
              detail={
                <List.Item.Detail
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Number" text={h.account} />
                      <List.Item.Detail.Metadata.Label title="Account ID" text={h.uuid ?? "unknown"} />
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.Label title="Config" text={tildePath(h.configPath, homedir())} />
                      <List.Item.Detail.Metadata.Label
                        title="signal-cli Data (keys)"
                        text={tildePath(h.signalDataDir, homedir())}
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Number" content={h.account} />
                  <Action.ShowInFinder title="Show Config in Finder" path={h.configPath} />
                  {refreshActions}
                </ActionPanel>
              }
            />
            <List.Item
              title="This Device"
              icon={Icon.Monitor}
              accessories={[{ text: thisDevice?.name ?? (devices.isLoading ? "…" : "unknown") }]}
              detail={
                <List.Item.Detail
                  markdown={
                    "# This device\n\nThe name your phone shows for this Mac under Settings → Linked devices." +
                    (thisDevice
                      ? `\n\n**${thisDevice.name ?? "(no name)"}**, linked ${day(thisDevice.createdAt)}.`
                      : "")
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Rename Device…"
                    icon={Icon.Pencil}
                    target={<RenameDeviceForm current={thisDevice?.name ?? ""} onRenamed={devices.revalidate} />}
                  />
                  <RelinkAction signalCli={h.signalCli} onLinked={revalidate} />
                  {refreshActions}
                </ActionPanel>
              }
            />
            <List.Item
              title="Linked Devices"
              icon={Icon.Devices}
              accessories={[{ text: devices.data ? String(devices.data.length) : devices.isLoading ? "…" : "?" }]}
              detail={<List.Item.Detail markdown={devicesMarkdown(devices.data)} />}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Show Linked Devices"
                    icon={Icon.List}
                    target={<DevicesList devices={devices.data ?? []} />}
                  />
                  {refreshActions}
                </ActionPanel>
              }
            />
            <List.Item
              title="Link Again"
              icon={Icon.Mobile}
              detail={
                <List.Item.Detail
                  markdown={
                    "# Link again\n\nScan a new QR code to link this Mac again, e.g. after it was unlinked on the " +
                    "phone or stopped receiving messages.\n\nYour phone gets a new linked device; remove the old " +
                    "entry there afterwards, since this Mac can't remove itself."
                  }
                />
              }
              actions={
                <ActionPanel>
                  <RelinkAction signalCli={h.signalCli} onLinked={revalidate} />
                </ActionPanel>
              }
            />
            <List.Item
              title="Unlink This Mac"
              icon={{ source: Icon.Trash, tintColor: Color.Red }}
              detail={
                <List.Item.Detail
                  markdown={
                    "# Unlink this Mac\n\nStops message delivery to this Mac and deletes:\n\n" +
                    `- signal-cli's keys for ${h.account}\n- the message store of this extension\n- \`${tildePath(h.configPath, homedir())}\`\n\n` +
                    "Your phone keeps all messages. Afterwards, remove this Mac under Signal → Settings → Linked devices " +
                    "on your phone: a linked device can't remove itself."
                  }
                />
              }
              actions={
                <ActionPanel>
                  <UnlinkAction account={h.account} deviceName={thisDevice?.name ?? null} />
                </ActionPanel>
              }
            />
          </>
        )}
      </List.Section>

      <List.Section title="signal-cli">
        <List.Item
          title="signal-cli"
          icon={
            cli.data?.version
              ? update.data
                ? { source: Icon.ArrowUpCircle, tintColor: Color.Orange }
                : { source: Icon.CheckCircle, tintColor: Color.Green }
              : cli.data
                ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                : Icon.Circle
          }
          accessories={[
            ...(update.data ? [{ tag: { value: `${update.data} available`, color: Color.Orange } }] : []),
            { text: cli.data?.version ?? (cli.data?.error ? "Error" : "…") },
          ]}
          detail={
            <List.Item.Detail
              markdown={
                cli.data?.error
                  ? `# signal-cli doesn't work\n\n\`\`\`\n${cli.data.error}\n\`\`\``
                  : `# signal-cli${cli.data?.version ? ` ${cli.data.version}` : ""}\n\n` +
                    (update.isLoading
                      ? "Checking Homebrew for updates…"
                      : update.data
                        ? `Version **${update.data}** is available. Signal stops accepting outdated clients after a few months.`
                        : brew
                          ? "Up to date according to Homebrew."
                          : "Homebrew not found; can't check for updates.")
              }
              metadata={
                cli.data?.bin ? (
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Path" text={cli.data.bin} />
                    <List.Item.Detail.Metadata.Label title="Version" text={cli.data.version ?? "—"} />
                  </List.Item.Detail.Metadata>
                ) : undefined
              }
            />
          }
          actions={
            <ActionPanel>
              {update.data && brew && (
                <Action title="Upgrade Signal-Cli" icon={Icon.ArrowUpCircle} onAction={upgrade} />
              )}
              {update.data && <Action.CopyToClipboard title="Copy Upgrade Command" content="brew upgrade signal-cli" />}
              {refreshActions}
            </ActionPanel>
          }
        />
        {h && (
          <>
            <List.Item
              title="Sync"
              icon={
                h.lastSyncError
                  ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                  : { source: Icon.CheckCircle, tintColor: Color.Green }
              }
              accessories={[
                ...(h.syncRunning ? [{ tag: { value: "Running", color: Color.Blue } }] : []),
                ...(h.lastSyncError ? [{ tag: { value: "Failing", color: Color.Red } }] : []),
                { text: ago(h.lastSyncAt) },
              ]}
              detail={
                <List.Item.Detail
                  markdown={
                    "# Sync\n\nThe **Unread Messages in Menu Bar** command pulls new messages once a minute; open Signal views " +
                    "pull every 20 seconds." +
                    (h.lastSyncError ? `\n\n**Last error:**\n\n\`\`\`\n${h.lastSyncError}\n\`\`\`` : "")
                  }
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Last Sync" text={when(h.lastSyncAt)} />
                      <List.Item.Detail.Metadata.Label title="Last Message Received" text={when(h.lastEventAt)} />
                      <List.Item.Detail.Metadata.Label title="Sync Running" text={h.syncRunning ? "Yes" : "No"} />
                      <List.Item.Detail.Metadata.Label title="Unread" text={String(h.unread)} />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action
                    title="Sync Now"
                    icon={Icon.ArrowClockwise}
                    onAction={async () => {
                      await withToast("Sync", async () => {
                        const res = await sync();
                        if (!res.ran) throw new Error("Another sync is running; it finishes on its own.");
                        return res.received === 1 ? "1 new message" : `${res.received} new messages`;
                      });
                      revalidate();
                    }}
                  />
                  <Action
                    title="Enable Menu Bar Unread Count"
                    icon={Icon.AppWindowList}
                    onAction={launch("unread-menu-bar")}
                  />
                  {refreshActions}
                </ActionPanel>
              }
            />
            <List.Item
              title="Contacts and Groups"
              icon={Icon.TwoPeople}
              accessories={[{ text: ago(h.contactsRefreshedAt) }]}
              detail={
                <List.Item.Detail
                  markdown={
                    "# Contacts and groups\n\nNames come from your phone. They are refreshed every 6 hours; refresh " +
                    `now if a new contact or group is missing.\n\nLast refreshed: ${when(h.contactsRefreshedAt)}`
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action
                    title="Refresh Contacts"
                    icon={Icon.TwoPeople}
                    onAction={async () => {
                      await withToast("Refresh contacts", () => refreshContacts());
                      revalidate();
                    }}
                  />
                  {refreshActions}
                </ActionPanel>
              }
            />
          </>
        )}
      </List.Section>

      <List.Section title="Preferences">
        <List.Item
          title="Preferences"
          icon={Icon.Gear}
          accessories={[{ text: prefsSummary }]}
          detail={
            <List.Item.Detail
              markdown={"# Preferences\n\nChanged in Raycast's settings for this extension (⌘,)."}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label
                    title="Mark Chats Read When Opened"
                    text={prefs.markReadOnOpen ? "On" : "Off"}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Send Read Receipts"
                    text={prefs.sendReadReceipts ? "On" : "Off"}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Download Attachments"
                    text={prefs.downloadAttachments ? "On" : "Off"}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Keep Messages"
                    text={KEEP_LABELS[prefs.keepMessages] ?? "forever"}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Hide Menu Bar When Read"
                    text={prefs.hideMenuBarWhenRead ? "On" : "Off"}
                  />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              {prefsAction}
              {refreshActions}
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

function DevicesList({ devices }: { devices: LinkedDevice[] }) {
  return (
    <List navigationTitle="Linked Devices">
      <List.Section title="Devices" subtitle="Remove devices on your phone: Signal → Settings → Linked devices">
        {devices.map((d) => (
          <List.Item
            key={d.id}
            title={d.name ?? (d.id === 1 ? "Phone" : "(no name)")}
            icon={d.id === 1 ? Icon.Mobile : Icon.Monitor}
            subtitle={`Linked ${day(d.createdAt)}`}
            accessories={[
              ...(d.isThisDevice ? [{ tag: { value: "This Mac", color: Color.Blue } }] : []),
              ...(d.id === 1 ? [{ tag: { value: "Primary", color: Color.SecondaryText } }] : []),
              { text: `Last seen ${day(d.lastSeenAt)}` },
            ]}
          />
        ))}
      </List.Section>
    </List>
  );
}

function RenameDeviceForm({ current, onRenamed }: { current: string; onRenamed: () => void }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Rename Device"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Rename"
            icon={Icon.Pencil}
            onSubmit={async ({ name }: { name: string }) => {
              if (await withToast("Rename device", () => renameDevice(name))) {
                onRenamed();
                pop();
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Device Name" placeholder="e.g. Raycast (MacBook Pro)" defaultValue={current} />
      <Form.Description text="Shown on your phone under Signal → Settings → Linked devices." />
    </Form>
  );
}

function UnlinkAction({ account, deviceName }: { account: string; deviceName: string | null }) {
  const { push } = useNavigation();
  return (
    <Action
      title="Unlink This Mac…"
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      onAction={async () => {
        const confirmed = await confirmAlert({
          title: "Unlink this Mac?",
          message:
            `This deletes signal-cli's keys for ${account} and every message stored by this extension. ` +
            "Your phone keeps all messages. This cannot be undone; to use Signal here again you link it again.",
          primaryAction: { title: "Unlink", style: Alert.ActionStyle.Destructive },
        });
        if (!confirmed) return;
        let unregisterError: string | undefined;
        const ok = await withToast("Unlink", async () => {
          ({ unregisterError } = await unlink());
        });
        if (ok) push(<UnlinkedView deviceName={deviceName} unregisterError={unregisterError} />);
      }}
    />
  );
}

function UnlinkedView({ deviceName, unregisterError }: { deviceName: string | null; unregisterError?: string }) {
  return (
    <Detail
      navigationTitle="Unlinked"
      markdown={[
        "# This Mac is unlinked",
        "",
        "Its keys, the config and the message store are deleted.",
        "",
        `**One more step on your phone:** Signal → Settings → Linked devices → remove **${deviceName ?? "Raycast"}**. ` +
          "A linked device can't remove itself.",
        ...(unregisterError
          ? [
              "",
              `Stopping message delivery failed (${unregisterError}); removing the device on your phone covers that too.`,
            ]
          : []),
      ].join("\n")}
      actions={
        <ActionPanel>
          <Action title="Set up Signal" icon={Icon.Mobile} onAction={launch("setup")} />
        </ActionPanel>
      }
    />
  );
}
