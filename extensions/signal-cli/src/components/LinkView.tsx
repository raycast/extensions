import {
  Action,
  ActionPanel,
  Detail,
  environment,
  Icon,
  launchCommand,
  LaunchType,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { chmodSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { refreshContacts, resetService, sync } from "../api";
import { loadConfig } from "../signal/config.ts";
import { deviceName, startLink, writeConfig } from "../signal/setup.ts";

type Phase =
  | { kind: "starting" }
  | { kind: "scan"; uri: string; png: string }
  | { kind: "finishing"; account: string }
  | { kind: "linked"; account: string; syncError?: string }
  | { kind: "failed"; message: string };

function previousAccount(): string | undefined {
  try {
    return loadConfig().account;
  } catch {
    return undefined;
  }
}

const launch = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });

/** Shows the QR code of a `signal-cli link` run and writes the config once the phone confirmed. */
export function LinkView({ signalCli, onLinked }: { signalCli: string; onLinked?: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>({ kind: "starting" });
  const [name, setName] = useState<string>();
  const { pop } = useNavigation();

  useEffect(() => {
    let live = true;
    let png: string | undefined;
    const removePng = () => png && rmSync(png, { force: true });
    setPhase({ kind: "starting" });

    let session: ReturnType<typeof startLink> | undefined;
    (async () => {
      const device = await deviceName();
      if (!live) return;
      setName(device);
      session = startLink(signalCli, device);

      session.uri
        .then(async (uri) => {
          mkdirSync(environment.supportPath, { recursive: true });
          // A new file per attempt, so Raycast doesn't show a cached image of the previous code.
          png = join(environment.supportPath, `link-qr-${Date.now()}.png`);
          await QRCode.toFile(png, uri, { width: 480, margin: 2, color: { dark: "#000000", light: "#ffffff" } });
          chmodSync(png, 0o600);
          if (live) setPhase({ kind: "scan", uri, png });
          else removePng();
        })
        .catch(() => undefined); // failures surface through `done`

      try {
        const account = await session.done;
        removePng();
        resetService();
        const previous = previousAccount();
        if (previous && previous !== account) {
          // A different number: don't mix its messages into the old account's store.
          for (const suffix of ["", "-wal", "-shm"])
            rmSync(join(environment.supportPath, `signal.db${suffix}`), { force: true });
        }
        writeConfig({ account, signalCli });
        if (!live) return;
        setPhase({ kind: "finishing", account });
        await showToast({ style: Toast.Style.Success, title: `Linked ${account}` });
        let syncError: string | undefined;
        try {
          // The first sync asks the phone for contacts and groups; refreshing then picks them up.
          await sync();
          await refreshContacts();
        } catch (err) {
          syncError = (err as Error).message;
        }
        onLinked?.();
        if (live) setPhase({ kind: "linked", account, syncError });
      } catch (err) {
        removePng();
        if (live) setPhase({ kind: "failed", message: (err as Error).message });
      }
    })();

    return () => {
      live = false;
      session?.cancel();
      removePng();
    };
  }, [attempt, signalCli]);

  const retry = (
    <Action title="Generate New QR Code" icon={Icon.ArrowClockwise} onAction={() => setAttempt((a) => a + 1)} />
  );

  switch (phase.kind) {
    case "starting":
      return <Detail isLoading markdown={"# Link Signal\n\nStarting signal-cli…"} />;

    case "scan":
      return (
        <Detail
          navigationTitle="Link Signal"
          markdown={[
            `![Signal link QR code](file://${encodeURI(phase.png)}?raycast-width=280&raycast-height=280)`,
            "",
            "**On your phone:** Signal → Settings → Linked devices → **Link new device**, then scan this code.",
            "",
            `This Mac appears as **${name ?? "Raycast"}**. The code expires after a few minutes.`,
          ].join("\n")}
          actions={
            <ActionPanel>
              {retry}
              <Action.CopyToClipboard title="Copy Link URI" content={phase.uri} />
              <Action title="Cancel" icon={Icon.XMarkCircle} onAction={pop} />
            </ActionPanel>
          }
        />
      );

    case "finishing":
      return (
        <Detail isLoading markdown={`# Linked ${phase.account}\n\nFetching contacts and groups from your phone…`} />
      );

    case "linked":
      return (
        <Detail
          navigationTitle="Signal Linked"
          markdown={[
            `# ✅ Linked ${phase.account}`,
            "",
            "This Mac now receives your Signal messages. Your phone sends contacts and groups in the background; " +
              "they show up after the next sync. Earlier message history is not transferred to linked devices.",
            "",
            "Enable **Unread Messages in Menu Bar** to pull new messages once a minute.",
            ...(phase.syncError ? ["", `**First sync failed:** ${phase.syncError}. It is retried automatically.`] : []),
          ].join("\n")}
          actions={
            <ActionPanel>
              <Action title="Open Conversations" icon={Icon.SpeechBubble} onAction={launch("conversations")} />
              <Action
                title="Enable Menu Bar Unread Count"
                icon={Icon.AppWindowList}
                onAction={launch("unread-menu-bar")}
              />
              <Action title="Show Unread Messages" icon={Icon.Envelope} onAction={launch("show-unread")} />
            </ActionPanel>
          }
        />
      );

    case "failed":
      return (
        <Detail
          navigationTitle="Link Signal"
          markdown={`# The QR code expired\n\nLinking did not complete. Generate a new code and scan it within a few minutes.\n\n\`\`\`\n${phase.message}\n\`\`\``}
          actions={
            <ActionPanel>
              {retry}
              <Action title="Cancel" icon={Icon.XMarkCircle} onAction={pop} />
            </ActionPanel>
          }
        />
      );
  }
}
