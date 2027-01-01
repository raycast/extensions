import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  Toast,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from '@raycast/api';
import { useState } from 'react';
import { showFailureToast, usePromise } from '@raycast/utils';
import {
  type ExtensionCollection,
  type FragranceCard,
  getMe,
  saveFragrance,
  searchFragrances,
} from './lib/api';
import { isApiKeyMode, signOutNoteboxd } from './lib/auth';
import { formatFragranceScore } from './lib/helpers';

function AddToCollectionForm({
  fragrance,
  collections,
  onCollectionsChanged,
}: {
  fragrance: FragranceCard;
  collections: ExtensionCollection[];
  onCollectionsChanged: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [selectedId, setSelectedId] = useState(collections[0]?.id ?? '__new__');
  const [newTitle, setNewTitle] = useState('');

  async function onSubmit() {
    if (selectedId === '__new__' && !newTitle.trim()) {
      await showFailureToast(new Error('Enter a collection title'), { title: 'Collection title required' });
      return;
    }
    try {
      await saveFragrance({
        target: 'collection',
        fragranceId: fragrance.id,
        ...(selectedId === '__new__'
          ? { createCollectionTitle: newTitle.trim() }
          : { collectionId: selectedId }),
      });
      await onCollectionsChanged();
      await showToast({
        style: Toast.Style.Success,
        title: 'Added to Collection',
        message: fragrance.name,
      });
      pop();
    } catch (err) {
      await showFailureToast(err, { title: 'Could not add to Collection' });
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add to Collection" onSubmit={() => void onSubmit()} />
        </ActionPanel>
      }
    >
      <Form.Description text={`${fragrance.brand.name} · ${fragrance.name}`} />
      <Form.Dropdown id="collectionId" title="Collection" value={selectedId} onChange={setSelectedId}>
        {collections.map((c) => (
          <Form.Dropdown.Item key={c.id} title={c.title} value={c.id} />
        ))}
        <Form.Dropdown.Item title="Create New Collection..." value="__new__" />
      </Form.Dropdown>
      {selectedId === '__new__' && (
        <Form.TextField
          id="newTitle"
          title="New Collection Title"
          placeholder="Winter Ambers"
          value={newTitle}
          onChange={setNewTitle}
        />
      )}
    </Form>
  );
}

export default function QuickSaveCommand() {
  const [query, setQuery] = useState('');
  const trimmed = query.trim();
  const {
    data: collectionsData,
    revalidate: revalidateCollections,
  } = usePromise(async () => (await getMe(false)).collections, [], { onError: () => {} });
  const collections = collectionsData ?? [];
  const { data, isLoading, error, revalidate } = usePromise(
    async (q: string) => {
      const res = await searchFragrances(q, 12);
      // Search may have completed OAuth sign-in; reload collections now.
      await revalidateCollections();
      return res.results;
    },
    [trimmed],
    { execute: trimmed.length > 0, onError: () => {} },
  );
  const results = trimmed ? (data ?? []) : [];

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Quick search to save a fragrance..."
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
      ) : results.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={trimmed ? 'No fragrances matched' : 'Quick Save Fragrance'}
          description="Type a fragrance name or house to save it."
        />
      ) : null}
      {results.map((item) => (
        <List.Item
          key={item.id}
          title={item.name}
          subtitle={item.brand.name}
          icon={item.imageUrl ?? Icon.Bookmark}
          accessories={[{ text: formatFragranceScore(item.communityScore) }]}
          actions={
            <ActionPanel>
              <Action
                title="Save as Own (Current)"
                icon={Icon.Bookmark}
                onAction={() =>
                  void saveFragrance({ target: 'cabinet', fragranceId: item.id, status: 'CURRENT' }).then(() =>
                    showToast({ style: Toast.Style.Success, title: 'Saved to Own', message: item.name }),
                  ).catch((err) => showFailureToast(err, { title: 'Could not save fragrance' }))
                }
              />
              <Action
                title="Save to Wishlist"
                icon={Icon.Heart}
                onAction={() =>
                  void saveFragrance({ target: 'wishlist', fragranceId: item.id }).then(() =>
                    showToast({ style: Toast.Style.Success, title: 'Added to Wishlist', message: item.name }),
                  ).catch((err) => showFailureToast(err, { title: 'Could not add to Wishlist' }))
                }
              />
              <Action
                title="Save as Tried / Sample"
                icon={Icon.Droplets}
                onAction={() =>
                  void saveFragrance({ target: 'cabinet', fragranceId: item.id, status: 'TRIED' }).then(() =>
                    showToast({ style: Toast.Style.Success, title: 'Saved as Tried', message: item.name }),
                  ).catch((err) => showFailureToast(err, { title: 'Could not save fragrance' }))
                }
              />
              <Action.Push
                title="Add to Collection..."
                icon={Icon.Folder}
                target={<AddToCollectionForm fragrance={item} collections={collections} onCollectionsChanged={async () => { await revalidateCollections(); }} />}
              />
              {isApiKeyMode() ? (
                <Action
                  title="Clear API Key in Preferences to Sign Out"
                  icon={Icon.Key}
                  onAction={() => void openExtensionPreferences()}
                />
              ) : (
                <Action
                  title="Sign Out"
                  icon={Icon.Logout}
                  style={Action.Style.Destructive}
                  onAction={() =>
                    void signOutNoteboxd()
                      .then(() => showToast({ style: Toast.Style.Success, title: 'Signed out' }))
                      .catch((err) => showFailureToast(err, { title: 'Could not sign out' }))
                  }
                />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
