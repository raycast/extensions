import { Action, ActionPanel, Alert, Icon, List, Toast, confirmAlert, openExtensionPreferences, showToast } from '@raycast/api';
import { useState } from 'react';
import { showFailureToast, usePromise } from '@raycast/utils';
import {
  type CabinetStatus,
  listSavedFragrances,
  logWearing,
  removeFragrance,
  saveFragrance,
} from './lib/api';
import { NOTEBOXD_URL } from './lib/helpers';

type FilterValue = 'CURRENT' | 'TRIED' | 'FINISHED' | 'WISHLIST';

export default function MyCabinetCommand() {
  const [filter, setFilter] = useState<FilterValue>('CURRENT');
  const { data, isLoading, error, revalidate } = usePromise(
    async (activeFilter: FilterValue) =>
      activeFilter === 'WISHLIST'
        ? (await listSavedFragrances('wishlist', undefined, 50)).data
        : (await listSavedFragrances('cabinet', activeFilter, 50)).data,
    [filter],
    { onError: () => {} },
  );
  const items = data ?? [];
  const refresh = async () => { await revalidate(); };

  async function handleMove(fragranceId: string, status: CabinetStatus) {
    try {
      await saveFragrance({ target: 'cabinet', fragranceId, status });
      await showToast({ style: Toast.Style.Success, title: `Moved to ${status.toLowerCase()}` });
      await refresh();
    } catch (err) {
      await showFailureToast(err, { title: 'Could not move fragrance' });
    }
  }

  async function handleRemove(fragranceId: string, fragranceName: string) {
    const confirmed = await confirmAlert({
      title: `Remove ${fragranceName}?`,
      message:
        filter === 'WISHLIST'
          ? 'This removes the fragrance from your Wishlist.'
          : 'This removes the fragrance from your Cabinet.',
      primaryAction: { title: 'Remove', style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await removeFragrance({
        target: filter === 'WISHLIST' ? 'wishlist' : 'cabinet',
        fragranceId,
      });
      await showToast({ style: Toast.Style.Success, title: 'Removed' });
      await refresh();
    } catch (err) {
      await showFailureToast(err, { title: 'Could not remove fragrance' });
    }
  }

  const baseUrl = NOTEBOXD_URL;

  return (
    <List
      isLoading={isLoading}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Cabinet"
          value={filter}
          onChange={(v) => setFilter(v as FilterValue)}
        >
          <List.Dropdown.Item title="Cabinet: Own (Current)" value="CURRENT" />
          <List.Dropdown.Item title="Cabinet: Tried / Samples" value="TRIED" />
          <List.Dropdown.Item title="Cabinet: Finished" value="FINISHED" />
          <List.Dropdown.Item title="Wishlist" value="WISHLIST" />
        </List.Dropdown>
      }
    >
      {error && items.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to load Cabinet"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={() => void openExtensionPreferences()} />
            </ActionPanel>
          }
        />
      ) : items.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Box}
          title="No fragrances in this Cabinet tab"
          description="Use Quick Save or Search Fragrances to add bottles."
        />
      ) : (
        items.map((row) => (
          <List.Item
            key={row.id}
            title={row.fragrance.name}
            subtitle={row.fragrance.brand.name}
            icon={row.fragrance.imageUrl ?? Icon.Droplets}
            accessories={
              row.fragrance.concentration ? [{ text: row.fragrance.concentration }] : undefined
            }
            actions={
              <ActionPanel>
                <Action
                  title="Log Wearing Today"
                  icon={Icon.CheckCircle}
                  onAction={() =>
                    void logWearing({ fragranceId: row.fragranceId })
                      .then(() =>
                        showToast({
                          style: Toast.Style.Success,
                          title: 'Logged Wearing Today',
                          message: row.fragrance.name,
                        }),
                      )
                      .catch((err) => showFailureToast(err, { title: 'Could not log Wearing Today' }))
                  }
                />
                {filter !== 'CURRENT' && (
                  <Action
                    title="Move to Own (Current)"
                    icon={Icon.Bookmark}
                    onAction={() => void handleMove(row.fragranceId, 'CURRENT')}
                  />
                )}
                {filter !== 'TRIED' && (
                  <Action
                    title="Move to Tried"
                    icon={Icon.Droplets}
                    onAction={() => void handleMove(row.fragranceId, 'TRIED')}
                  />
                )}
                <Action.OpenInBrowser url={`${baseUrl}/fragrances/${row.fragrance.slug}`} />
                <Action
                  title={filter === 'WISHLIST' ? 'Remove from Wishlist' : 'Remove from Cabinet'}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => void handleRemove(row.fragranceId, row.fragrance.name)}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
