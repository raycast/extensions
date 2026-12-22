import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { getExpiresAt, getRecentUploads, type StoredUpload } from "../lib/storage";

const MINUTE_MS = 60 * 1000;
const SOON_MS = 60 * MINUTE_MS;

function timeLeft(ms: number): string {
  const minutes = Math.max(1, Math.floor(ms / MINUTE_MS));
  const hours = Math.floor(minutes / 60);
  return hours >= 1 ? `${hours}h left` : `${minutes}m left`;
}

// Reads history without pruning it: a background refresh must never write over an upload saved meanwhile.
async function loadUploads() {
  const now = Date.now();
  const uploads = await getRecentUploads();
  return uploads
    .map((upload: StoredUpload) => ({ upload, expiresAt: getExpiresAt(upload).getTime() }))
    .filter(({ expiresAt }) => expiresAt > now)
    .sort((first, second) => first.expiresAt - second.expiresAt)
    .slice(0, 12);
}

export default function ActiveUploads() {
  const {
    data: uploads = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(loadUploads, [], {
    onError: () => undefined,
  });
  const [now, setNow] = useState(Date.now);

  // Keeps the time left current while the card stays on screen.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(timer);
  }, []);

  const active = uploads.filter(({ expiresAt }) => expiresAt > now);

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="View Recent Uploads"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "recent-uploads", type: LaunchType.UserInitiated })}
          />
          <Action
            title="Upload to Litterbox"
            icon={Icon.Upload}
            onAction={() => launchCommand({ name: "upload-to-litterbox", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {active.map(({ upload, expiresAt }) => {
        const left = expiresAt - now;
        const soon = left <= SOON_MS;
        return (
          <Widget.List.Item
            key={`${upload.uploadedAt}-${upload.url}`}
            id={`${upload.uploadedAt}-${upload.url}`}
            title={upload.filename}
            icon={{ source: Icon.Document, tintColor: Color.SecondaryText }}
            accessories={[
              {
                text: { value: timeLeft(left), color: soon ? Color.Orange : Color.SecondaryText },
                tooltip: `Expires ${new Date(expiresAt).toLocaleString()}`,
              },
            ]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy URL" content={upload.url} />
                <Action.OpenInBrowser title="Open in Browser" url={upload.url} />
              </ActionPanel>
            }
          />
        );
      })}
      <Widget.EmptyState
        title={error ? "Couldn’t Load Uploads" : "No active uploads"}
        subtitle={error ? error.message : "Uploads appear here until they expire"}
      />
    </Widget.List>
  );
}
