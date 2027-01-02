import {
  Action,
  ActionPanel,
  Clipboard,
  confirmAlert,
  Detail,
  environment,
  Icon,
  showHUD,
  showInFinder,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { join } from "node:path";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import QRCode from "qrcode";
import { LoginRequired } from "./auth";
import login from "./login";
import { escapeText, Talk } from "./model";

export async function attempt<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    await showFailureToast(error, { title: "Inalia" });
  }
}
export async function change(
  title: string,
  detail: string,
  work: () => Promise<unknown>,
  refresh?: () => unknown,
) {
  if (!(await confirmAlert({ title, message: detail, primaryAction: { title: "Confirm" } }))) return;
  await attempt(async () => {
    await work();
    await showToast(Toast.Style.Success, "Updated in Inalia");
    refresh?.();
  });
}
export function ErrorView({ error, retry }: { error: Error; retry: () => unknown }) {
  return (
    <Detail
      markdown={`# Inalia\n\n${escapeText(error.message)}`}
      actions={
        <ActionPanel>
          {error instanceof LoginRequired && (
            <Action title="Log in to Inalia" icon={Icon.Person} onAction={login} />
          )}
          <Action
            icon={Icon.TwoArrowsClockwise}
            title="Try Again"
            onAction={() => {
              retry();
            }}
          />
        </ActionPanel>
      }
    />
  );
}
export type TalkViewProps = { talk: Talk; root?: boolean };
export function QR({
  talk,
  root,
  initial = false,
  poll,
}: TalkViewProps & {
  initial?: boolean;
  poll?: { title: string; url: string };
}) {
  const [feedback, setFeedback] = useState(initial);
  const url = poll?.url ?? (feedback ? talk.urls.tiny_feedback : talk.urls.tiny_overview);
  const title = poll?.title ?? (feedback ? "Leave feedback" : "Join the talk");
  const { data, error, isLoading, revalidate } = usePromise(
    async (link: string) => ({
      link,
      png: await QRCode.toDataURL(link, { width: 800, margin: 4, errorCorrectionLevel: "M" }),
    }),
    [url],
  );
  if (error) return <ErrorView error={error} retry={revalidate} />;
  const png = data?.link === url ? data.png : undefined;
  async function save(copy: boolean) {
    if (!png) return;
    const path = join(
      copy ? environment.supportPath : join(homedir(), "Downloads"),
      `inalia-${copy ? "clipboard" : randomUUID()}.png`,
    );
    await writeFile(path, Buffer.from(png.split(",")[1], "base64"));
    if (copy) {
      await Clipboard.copy({ file: path });
      await showHUD("Copied QR code");
    } else await showInFinder(path);
  }
  return (
    <Detail
      navigationTitle={root ? undefined : talk.title}
      isLoading={isLoading}
      markdown={
        png ? `# ${escapeText(title)}\n\n![QR code](${png}?raycast-height=290)\n\n${escapeText(url)}` : ""
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Link" content={url} />
          {!poll && (
            <Action
              title={feedback ? "Show Audience Code" : "Show Feedback Code"}
              icon={Icon.Switch}
              onAction={() => setFeedback(!feedback)}
            />
          )}
          <Action icon={Icon.Clipboard} title="Copy QR Image" onAction={() => attempt(() => save(true))} />
          <Action
            title="Save PNG to Downloads"
            icon={Icon.Download}
            onAction={() => attempt(() => save(false))}
          />
        </ActionPanel>
      }
    />
  );
}
