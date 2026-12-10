import { Action, ActionPanel, Icon, List, Toast, showToast } from '@raycast/api';
import { useEffect, useState } from 'react';
import {
  type CabinetStatus,
  type SavedEntryRow,
  listSavedFragrances,
  logWearing,
  removeFragrance,
  saveFragrance,
} from './lib/api';
import { getApiBaseUrl } from './lib/auth';
import { showFailureToast } from './lib/toast';

type FilterValue = 'CURRENT' | 'TRIED' | 'FINISHED' | 'WISHLIST';

export default function MyCabinetCommand() {
  const [filter, setFilter] = useState<FilterValue>('CURRENT');
  const [items, setItems] = useState<SavedEntryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  async function refresh(activeFilter: FilterValue) {
    setIsLoading(true);
    try {
      const res =
        activeFilter === 'WISHLIST'
          ? await listSavedFragrances('wishlist', undefined, 50)
          : await listSavedFragrances('cabinet', activeFilter, 50);
      setItems(res.data);
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: 'Failed to load Cabinet',
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void refresh(filter);
  }, [filter]);

  async function handleMove(fragranceId: string, status: CabinetStatus) {
    try {
      await saveFragrance({ target: 'cabinet', fragranceId, status });
      await showToast({ style: Toast.Style.Success, title: `Moved to ${status.toLowerCase()}` });
      await refresh(filter);
    } catch (err) {
      await showFailureToast('Could not move fragrance', err);
    }
  }

  async function handleRemove(fragranceId: string) {
    try {
      await removeFragrance({
        target: filter === 'WISHLIST' ? 'wishlist' : 'cabinet',
        fragranceId,
      });
      await showToast({ style: Toast.Style.Success, title: 'Removed' });
      await refresh(filter);
    } catch (err) {
      await showFailureToast('Could not remove fragrance', err);
    }
  }

  const baseUrl = getApiBaseUrl();

  return (
    <List
      isLoading={isLoading}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Shelf"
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
      {items.length === 0 && !isLoading ? (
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
                      .catch((err) => showFailureToast('Could not log Wearing Today', err))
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
                  onAction={() => void handleRemove(row.fragranceId)}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
