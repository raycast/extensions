import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  getPreferenceValues,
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
import {
  appLink,
  downloadName,
  keyPrint,
  sentWords,
  statusOf,
  waitingFor,
  words,
  type EnvelopePage,
  type Status,
  type Envelope,
} from "./lib/logic";

const TONE = { blue: Color.Blue, green: Color.Green, red: Color.Red, grey: Color.SecondaryText };

export default function MyRequests() {
  const [status, setStatus] = useState<"" | Status>("");
  const { apiKey } = getPreferenceValues<Preferences>();
  const { data, error, isLoading, pagination, revalidate } = useCachedPromise(
    // The first argument only keeps the cache of each key apart.
    (_key: string, s: string) => async (options: { page: number; cursor?: string }) => {
      const query = new URLSearchParams({ limit: "50" });
      if (s) query.set("status", s);
      if (options.cursor) query.set("cursor", options.cursor);
      const page = await call<EnvelopePage>("GET", `/envelopes?${query}`);
      return { data: page.data, hasMore: page.has_more, cursor: page.next_cursor ?? undefined };
    },
    [keyPrint(apiKey), status],
    { keepPreviousData: true, failureToastOptions: { title: "Could not load your requests" } },
  );

  async function remind(e: Envelope) {
    const t = await showToast({ style: Toast.Style.Animated, title: "Sending a reminder…" });
    try {
      await call("POST", `/envelopes/${encodeURIComponent(e.id)}/remind`, {});
      t.style = Toast.Style.Success;
      const said = sentWords(apiKey);
      t.title = said.reminded;
      t.message = said.remindedLine;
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
      pagination={pagination}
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
