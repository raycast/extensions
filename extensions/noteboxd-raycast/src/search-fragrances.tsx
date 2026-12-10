import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  Toast,
  openExtensionPreferences,
  showToast,
} from '@raycast/api';
import { useState } from 'react';
import { showFailureToast, usePromise } from '@raycast/utils';
import {
  type CabinetStatus,
  type FragranceCard,
  logWearing,
  saveFragrance,
  searchFragrances,
} from './lib/api';
import { getApiBaseUrl, isApiKeyMode, signOutNoteboxd } from './lib/auth';
import { formatFragranceScore } from './lib/helpers';

export default function SearchFragrancesCommand() {
  const [query, setQuery] = useState('');
  const trimmed = query.trim();
  const { data, isLoading, error, revalidate, mutate } = usePromise(
    async (q: string) => (await searchFragrances(q, 18)).results,
    [trimmed],
    { execute: trimmed.length > 0, onError: () => {} },
  );
  const results = trimmed ? (data ?? []) : [];

  async function handleSaveCabinet(item: FragranceCard, status: CabinetStatus) {
    try {
      const res = await saveFragrance({ target: 'cabinet', fragranceId: item.id, status });
      await mutate(undefined, {
        optimisticUpdate: (prev) =>
          (prev ?? []).map((r) => (r.id === item.id ? { ...r, viewerState: res.viewerState } : r)),
      });
      await showToast({
        style: Toast.Style.Success,
        title: `Saved to Cabinet (${status.toLowerCase()})`,
        message: `${item.brand.name} · ${item.name}`,
      });
    } catch (err) {
      await showFailureToast(err, { title: 'Could not save to Cabinet' });
    }
  }

  async function handleWishlist(item: FragranceCard) {
    try {
      const res = await saveFragrance({ target: 'wishlist', fragranceId: item.id });
      await mutate(undefined, {
        optimisticUpdate: (prev) =>
          (prev ?? []).map((r) => (r.id === item.id ? { ...r, viewerState: res.viewerState } : r)),
      });
      await showToast({
        style: Toast.Style.Success,
        title: 'Added to Wishlist',
        message: `${item.brand.name} · ${item.name}`,
      });
    } catch (err) {
      await showFailureToast(err, { title: 'Could not add to Wishlist' });
    }
  }

  async function handleWear(item: FragranceCard) {
    try {
      await logWearing({ fragranceId: item.id });
      await showToast({
        style: Toast.Style.Success,
        title: 'Logged as Wearing Today',
        message: `${item.brand.name} · ${item.name}`,
      });
    } catch (err) {
      await showFailureToast(err, { title: 'Could not log Wearing Today' });
    }
  }

  const baseUrl = getApiBaseUrl();

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={results.length > 0}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search fragrances or houses on Noteboxd..."
      throttle
    >
      {error && results.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Search failed"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={() => void openExtensionPreferences()} />
            </ActionPanel>
          }
        />
      ) : results.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={query.trim() ? 'No fragrances matched' : 'Search Noteboxd'}
          description="Type a fragrance name or house (e.g. Guerlain Shalimar, Oud Wood, Naxos)."
        />
      ) : (
        results.map((item) => {
          const scoreText = formatFragranceScore(item.communityScore);
          const detailMd = [
            `# ${item.name}`,
            `**${item.brand.name}**${item.concentration ? ` · ${item.concentration}` : ''}${item.launchYear ? ` · ${item.launchYear}` : ''}`,
            '',
            item.imageUrl
              ? `![${item.name}](${item.imageUrl}${item.imageUrl.includes('?') ? '&' : '?'}raycast-height=220)`
              : '',
            '',
            item.topNotes.length > 0
              ? `**Top Notes:** ${item.topNotes.map((n) => n.name).join(', ')}`
              : '',
            item.accords.length > 0 ? `**Accords:** ${item.accords.slice(0, 5).join(', ')}` : '',
          ]
            .filter(Boolean)
            .join('\n');

          return (
            <List.Item
              key={item.id}
              title={item.name}
              subtitle={item.brand.name}
              icon={item.imageUrl ?? Icon.Droplets}
              accessories={[
                ...(item.viewerState?.cabinetStatus
                  ? [{ tag: { value: item.viewerState.cabinetStatus, color: Color.Blue } }]
                  : []),
                { text: scoreText },
              ]}
              detail={
                <List.Item.Detail
                  markdown={detailMd}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Community Score" text={scoreText} />
                      <List.Item.Detail.Metadata.Label
                        title="Ratings"
                        text={String(item.ratingCount)}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Cabinets"
                        text={String(item.cabinetCount)}
                      />
                      {item.familyPrimary && (
                        <List.Item.Detail.Metadata.Label
                          title="Olfactory Family"
                          text={item.familyPrimary}
                        />
                      )}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action
                    title="Log Wearing Today"
                    icon={Icon.CheckCircle}
                    onAction={() => void handleWear(item)}
                  />
                  <Action
                    title="Save to Cabinet (Own / Current)"
                    icon={Icon.Bookmark}
                    onAction={() => void handleSaveCabinet(item, 'CURRENT')}
                  />
                  <Action
                    title="Save to Cabinet (Tried / Sample)"
                    icon={Icon.Droplets}
                    onAction={() => void handleSaveCabinet(item, 'TRIED')}
                  />
                  <Action
                    title="Save to Cabinet (Finished)"
                    icon={Icon.Box}
                    onAction={() => void handleSaveCabinet(item, 'FINISHED')}
                  />
                  <Action
                    title="Add to Wishlist"
                    icon={Icon.Heart}
                    onAction={() => void handleWishlist(item)}
                  />
                  <Action.OpenInBrowser url={item.url || `${baseUrl}/fragrances/${item.slug}`} />
                  <Action.CopyToClipboard
                    title="Copy Noteboxd URL"
                    content={item.url || `${baseUrl}/fragrances/${item.slug}`}
                  />
                  {isApiKeyMode() ? (
                    <Action
                      title="Clear API Key in Preferences to Sign Out"
                      icon={Icon.Key}
                      onAction={() => void openExtensionPreferences()}
                    />
                  ) : (
                    <Action
                      title="Sign Out of Noteboxd"
                      icon={Icon.Logout}
                      style={Action.Style.Destructive}
                      onAction={() =>
                        void signOutNoteboxd().then(() =>
                          showToast({ style: Toast.Style.Success, title: 'Signed out' }),
                        )
                      }
                    />
                  )}
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
