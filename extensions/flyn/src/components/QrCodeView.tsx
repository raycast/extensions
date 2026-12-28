import { Action, ActionPanel, Detail, Icon, Keyboard, Toast, environment, showInFinder, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { constants } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { flynClient } from "../lib/auth";
import { FlynLink } from "../lib/flyn-api";
import { errorMessage } from "../lib/errors";
import { LoadErrorActions } from "./LoadErrorActions";

function safeFileName(slug: string): string {
  return `flyn-${slug.replace(/[^a-zA-Z0-9_-]/g, "_")}-qr`;
}

/** Copies the image to Downloads under a name that is still free, so an earlier download is never replaced. */
async function saveToDownloads(source: string, slug: string): Promise<string> {
  const base = join(homedir(), "Downloads", safeFileName(slug));
  for (let n = 1; ; n++) {
    const target = n === 1 ? `${base}.png` : `${base}-${n}.png`;
    try {
      await copyFile(source, target, constants.COPYFILE_EXCL);
      return target;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST" || n >= 1000) throw e;
    }
  }
}

async function loadQr(link: FlynLink): Promise<{ path: string; shortUrl: string }> {
  const qr = await flynClient().linkQr(link.id, 512);
  const match = qr.qrDataUrl.match(/^data:image\/png;base64,(.+)$/);
  if (!match) throw new Error("Flyn did not return a PNG QR code.");
  const dir = join(environment.supportPath, "qr");
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${safeFileName(link.id)}.png`);
  await writeFile(path, Buffer.from(match[1], "base64"));
  return { path, shortUrl: qr.shortUrl };
}

export function QrCodeView({ link }: { link: FlynLink }) {
  const { data, isLoading, error, revalidate } = usePromise(loadQr, [link]);

  const markdown = error
    ? `# Could not load the QR code\n\n${errorMessage(error)}`
    : data
      ? `![QR code for ${data.shortUrl}](${encodeURI(`file://${data.path}`)}?raycast-height=270)\n\n\`${data.shortUrl}\`\n\nScans of this code are counted as QR scans in Flyn.`
      : "";

  return (
    <Detail
      navigationTitle={`QR Code: ${link.slug}`}
      isLoading={isLoading}
      markdown={markdown}
      actions={
        data ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy QR Code Image" content={{ file: data.path }} />
            <Action
              title="Save to Downloads"
              icon={Icon.Download}
              shortcut={Keyboard.Shortcut.Common.Save}
              onAction={async () => {
                try {
                  const target = await saveToDownloads(data.path, link.slug);
                  await showToast({
                    style: Toast.Style.Success,
                    title: "Saved the QR code to Downloads",
                    message: basename(target),
                    primaryAction: { title: "Show in Finder", onAction: () => showInFinder(target) },
                  });
                } catch (e) {
                  await showFailureToast(e, { title: "Could not save the QR code" });
                }
              }}
            />
            <Action.CopyToClipboard
              title="Copy Short Link"
              content={link.shortUrl}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel>
        ) : error ? (
          <LoadErrorActions onRetry={revalidate} />
        ) : undefined
      }
    />
  );
}
