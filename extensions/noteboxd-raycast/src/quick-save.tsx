import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  Toast,
  showToast,
  useNavigation,
} from '@raycast/api';
import { useEffect, useState } from 'react';
import {
  type ExtensionCollection,
  type FragranceCard,
  getMe,
  saveFragrance,
  searchFragrances,
} from './lib/api';
import { signOutNoteboxd } from './lib/auth';
import { formatFragranceScore } from './lib/helpers';
import { showFailureToast } from './lib/toast';

function AddToCollectionForm({
  fragrance,
  collections,
}: {
  fragrance: FragranceCard;
  collections: ExtensionCollection[];
}) {
  const { pop } = useNavigation();
  const [selectedId, setSelectedId] = useState(collections[0]?.id ?? '__new__');
  const [newTitle, setNewTitle] = useState('');

  async function onSubmit() {
    if (selectedId === '__new__' && !newTitle.trim()) {
      await showToast({ style: Toast.Style.Failure, title: 'Enter a collection title' });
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
      await showToast({
        style: Toast.Style.Success,
        title: 'Added to Collection',
        message: fragrance.name,
      });
      pop();
    } catch (err) {
      await showFailureToast('Could not add to Collection', err);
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
  const [results, setResults] = useState<FragranceCard[]>([]);
  const [collections, setCollections] = useState<ExtensionCollection[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    void getMe(false)
      .then((me) => setCollections(me.collections))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await searchFragrances(q, 12);
        if (!cancelled) setResults(res.results);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Quick search to save a fragrance..."
    >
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
                  ).catch((err) => showFailureToast('Could not save fragrance', err))
                }
              />
              <Action
                title="Save to Wishlist"
                icon={Icon.Heart}
                onAction={() =>
                  void saveFragrance({ target: 'wishlist', fragranceId: item.id }).then(() =>
                    showToast({ style: Toast.Style.Success, title: 'Added to Wishlist', message: item.name }),
                  ).catch((err) => showFailureToast('Could not add to Wishlist', err))
                }
              />
              <Action
                title="Save as Tried / Sample"
                icon={Icon.Droplets}
                onAction={() =>
                  void saveFragrance({ target: 'cabinet', fragranceId: item.id, status: 'TRIED' }).then(() =>
                    showToast({ style: Toast.Style.Success, title: 'Saved as Tried', message: item.name }),
                  ).catch((err) => showFailureToast('Could not save fragrance', err))
                }
              />
              <Action.Push
                title="Add to Collection..."
                icon={Icon.Folder}
                target={<AddToCollectionForm fragrance={item} collections={collections} />}
              />
              <Action
                title="Sign Out"
                icon={Icon.Logout}
                style={Action.Style.Destructive}
                onAction={() => void signOutNoteboxd()}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
