import { Action, ActionPanel, Icon, List } from '@raycast/api';
import { useState } from 'react';
import { useCachedPromise } from '@raycast/utils';
import { buildNoteMarkdown, fullNpub, noteTitle, noteWebUrl, statsLine, type TrendingNote } from './nostr-content';
import { fetchTrendingNotes } from './nostr-read';

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchTrendingNotes, [], {
    keepPreviousData: true,
    failureToastOptions: { title: 'Failed to load trending notes' },
  });

  const notes = data ?? [];
  const [showMetadata, setShowMetadata] = useState(false); // bottom-right details hidden by default

  return (
    <List isLoading={isLoading} isShowingDetail searchBarPlaceholder="Filter trending notes">
      {!isLoading && notes.length === 0 ? (
        <List.EmptyView
          icon={error ? Icon.ExclamationMark : Icon.Stars}
          title={error ? 'Could not load trending notes' : 'No trending notes'}
          description={error ? String(error) : 'Nothing trending right now. Try again later.'}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        notes.map((n) => (
          <NoteItem
            key={n.id}
            note={n}
            showMetadata={showMetadata}
            onToggleMetadata={() => setShowMetadata((v) => !v)}
          />
        ))
      )}
    </List>
  );
}

function NoteItem({
  note,
  showMetadata,
  onToggleMetadata,
}: {
  note: TrendingNote;
  showMetadata: boolean;
  onToggleMetadata: () => void;
}) {
  const authorName = note.author.displayName || note.author.name || note.npub;
  const webUrl = noteWebUrl(note.id, note.pubkey);

  return (
    <List.Item
      id={note.id}
      icon={{ source: note.author.picture ?? Icon.Person, fallback: Icon.Person }}
      title={noteTitle(note.content)}
      subtitle={authorName}
      keywords={[note.author.name, note.author.displayName ?? '', note.author.nip05 ?? '']}
      // one accessory only: the list column is narrow beside the detail pane, which shows every stat
      accessories={[{ icon: Icon.Heart, text: String(note.reactions), tooltip: statsLine(note) }]}
      detail={
        <List.Item.Detail
          markdown={buildNoteMarkdown(note)}
          metadata={
            showMetadata ? (
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label
                  title="Author"
                  text={authorName}
                  icon={note.author.picture ?? Icon.Person}
                />
                <List.Item.Detail.Metadata.Label title="npub" text={note.npub} />
                {note.author.nip05 ? <List.Item.Detail.Metadata.Label title="NIP-05" text={note.author.nip05} /> : null}
                <List.Item.Detail.Metadata.Separator />
                <List.Item.Detail.Metadata.Label title="Posted" text={formatTimestamp(note.createdAt)} />
                <List.Item.Detail.Metadata.Label title="Engagement" text={statsLine(note)} />
                <List.Item.Detail.Metadata.Label title="Sats zapped" text={String(note.zapAmount)} />
                <List.Item.Detail.Metadata.Separator />
                <List.Item.Detail.Metadata.Link title="Note" target={webUrl} text="njump.me" />
                {note.images.length > 0 ? (
                  <List.Item.Detail.Metadata.Label title="Images" text={String(note.images.length)} icon={Icon.Image} />
                ) : null}
                {note.videos.length > 0 ? (
                  <List.Item.Detail.Metadata.Label title="Videos" text={String(note.videos.length)} icon={Icon.Video} />
                ) : null}
              </List.Item.Detail.Metadata>
            ) : undefined
          }
        />
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action
              title={showMetadata ? 'Hide Details' : 'Show Details'}
              icon={showMetadata ? Icon.EyeDisabled : Icon.Eye}
              onAction={onToggleMetadata}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open Note in Browser" url={webUrl} />
            <Action.CopyToClipboard title="Copy Note Text" content={note.content} />
            <Action.CopyToClipboard title="Copy Link" content={webUrl} />
            <Action.CopyToClipboard title="Copy Note ID" content={note.id} />
            <Action.CopyToClipboard title="Copy Author Npub" content={fullNpub(note.pubkey)} />
          </ActionPanel.Section>
          {note.videos.length > 0 ? (
            <ActionPanel.Section title="Videos">
              {note.videos.map((v, i) => (
                <Action.OpenInBrowser key={v} title={`Open Video ${i + 1} in Browser`} url={v} icon={Icon.Video} />
              ))}
            </ActionPanel.Section>
          ) : null}
          {note.images.length > 0 ? (
            <ActionPanel.Section title="Images">
              {note.images.map((img, i) => (
                <Action.OpenInBrowser key={img} title={`Open Image ${i + 1} in Browser`} url={img} icon={Icon.Image} />
              ))}
            </ActionPanel.Section>
          ) : null}
        </ActionPanel>
      }
    />
  );
}

function formatTimestamp(createdAt: number): string {
  return new Date(createdAt * 1000).toLocaleString();
}
