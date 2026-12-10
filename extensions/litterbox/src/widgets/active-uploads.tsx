import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getExpiresAt, getNonExpiredUploads, type StoredUpload } from "../lib/storage";

const SOON_MS = 60 * 60 * 1000;

function timeLeft(ms: number): string {
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours >= 1 ? `${hours}h left` : `${minutes}m left`;
}

async function loadUploads() {
  const uploads = await getNonExpiredUploads();
  return uploads
    .map((upload: StoredUpload) => ({ upload, expiresAt: getExpiresAt(upload).getTime() }))
    .sort((first, second) => first.expiresAt - second.expiresAt)
    .slice(0, 12);
}

export default function ActiveUploads() {
  const { data: uploads = [], isLoading, revalidate } = useCachedPromise(loadUploads, []);
  const now = Date.now();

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
      {uploads.map(({ upload, expiresAt }) => {
        const left = expiresAt - now;
        const soon = left <= SOON_MS;
        return (
          <Widget.List.Item
            key={`${upload.uploadedAt}-${upload.url}`}
            id={`${upload.uploadedAt}-${upload.url}`}
            title={upload.filename}
            icon={{ source: Icon.Document, tintColor: soon ? Color.Orange : Color.SecondaryText }}
            accessories={[
              { text: timeLeft(left), tooltip: `Expires ${new Date(expiresAt).toLocaleString()}` },
              ...(soon
                ? [{ icon: { source: Icon.Clock, tintColor: Color.Orange }, tooltip: "Expires within an hour" }]
                : []),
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
      <Widget.EmptyState title="No active uploads" subtitle="Uploads appear here until they expire" />
    </Widget.List>
  );
}
