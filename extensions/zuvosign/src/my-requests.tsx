import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  openExtensionPreferences,
  showInFinder,
  showToast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { call } from "./lib/api";
import { appLink, downloadName, statusOf, waitingFor, words, type Envelope, type Status } from "./lib/logic";

const TONE = { blue: Color.Blue, green: Color.Green, red: Color.Red, grey: Color.SecondaryText };

export default function MyRequests() {
  const [status, setStatus] = useState<"" | Status>("");
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (s: string) =>
      (await call<{ data: Envelope[] }>("GET", `/envelopes?limit=50${s ? `&status=${s}` : ""}`)).data,
    [status],
    { keepPreviousData: true, failureToastOptions: { title: "Could not load your requests" } },
  );

  async function remind(e: Envelope) {
    const t = await showToast({ style: Toast.Style.Animated, title: "Sending a reminder…" });
    try {
      await call("POST", `/envelopes/${encodeURIComponent(e.id)}/remind`, {});
      t.style = Toast.Style.Success;
      t.title = "Reminder sent";
    } catch (err) {
      t.style = Toast.Style.Failure;
      t.title = "No reminder sent";
      t.message = err instanceof Error ? err.message : String(err);
    }
  }

  async function download(e: Envelope) {
    const t = await showToast({ style: Toast.Style.Animated, title: "Downloading…" });
    try {
      const pdf = await call<Buffer>("GET", `/envelopes/${encodeURIComponent(e.id)}/download?file=signed`);
      let path = join(homedir(), "Downloads", downloadName(e.title));
      await writeFile(path, pdf, { flag: "wx" }).catch(async (err: NodeJS.ErrnoException) => {
        if (err.code !== "EEXIST") throw err;
        path = path.replace(/\.pdf$/, ` ${Date.now()}.pdf`);
        await writeFile(path, pdf, { flag: "wx" });
      });
      t.style = Toast.Style.Success;
      t.title = "Saved in Downloads";
      t.primaryAction = { title: `Show in ${words(process.platform).files}`, onAction: () => showInFinder(path) };
    } catch (err) {
      t.style = Toast.Style.Failure;
      t.title = "Not downloaded";
      t.message = err instanceof Error ? err.message : String(err);
    }
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search by title"
      searchBarAccessory={
        <List.Dropdown tooltip="Status" value={status} onChange={(v) => setStatus(v as "" | Status)}>
          <List.Dropdown.Item title="All" value="" />
          {(["sent", "completed", "declined", "voided", "expired", "draft"] as Status[]).map((s) => (
            <List.Dropdown.Item key={s} title={statusOf(s).label} value={s} />
          ))}
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load your requests"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Document}
          title="No requests here"
          description="Send a PDF with Send PDF for Signature."
        />
      )}
      {(data ?? []).map((e) => {
        const st = statusOf(e.status);
        const who = waitingFor(e);
        return (
          <List.Item
            key={e.id}
            title={e.title}
            subtitle={who ? `Waiting for ${who}` : undefined}
            accessories={[
              { tag: { value: st.label, color: TONE[st.tone] } },
              { date: new Date(e.completed_at ?? e.sent_at ?? e.created_at), tooltip: "Last step" },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open in ZuvoSign" url={appLink(e.id, e.status === "draft")} />
                {e.status === "sent" && (
                  <Action
                    title="Send Reminder"
                    icon={Icon.Bell}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "r" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "r" },
                    }}
                    onAction={() => remind(e)}
                  />
                )}
                {e.status === "completed" && (
                  <Action
                    title="Download Signed PDF"
                    icon={Icon.Download}
                    shortcut={{
                      macOS: { modifiers: ["cmd"], key: "d" },
                      Windows: { modifiers: ["ctrl"], key: "d" },
                    }}
                    onAction={() => download(e)}
                  />
                )}
                <Action.CopyToClipboard title="Copy Request ID" content={e.id} />
                <Action
                  title="Reload"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
