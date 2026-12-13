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
  getWearingToday,
  logWearing,
  searchFragrances,
} from './lib/api';

function WearNoteForm({
  fragranceId,
  fragranceLabel,
  onLogged,
}: {
  fragranceId: string;
  fragranceLabel: string;
  onLogged: () => void;
}) {
  const { pop } = useNavigation();
  const [note, setNote] = useState('');

  async function handleSubmit() {
    try {
      await logWearing({ fragranceId, note: note.trim() || undefined });
      await showToast({
        style: Toast.Style.Success,
        title: 'Logged Wearing Today',
        message: fragranceLabel,
      });
      onLogged();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: 'Could not log Wearing Today' });
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Log Wearing Today" onSubmit={() => void handleSubmit()} />
        </ActionPanel>
      }
    >
      <Form.Description text={`Logging ${fragranceLabel}`} />
      <Form.TextField
        id="note"
        title="Wear Note (Optional)"
        placeholder="Cold morning, 2 sprays..."
        value={note}
        onChange={setNote}
      />
    </Form>
  );
}

export default function LogWearingCommand() {
  const [query, setQuery] = useState('');
  const trimmed = query.trim();
  const {
    data: wearing,
    isLoading: wearingLoading,
    error: wearingError,
    revalidate: revalidateWearing,
  } = usePromise(async () => getWearingToday(true), [], { onError: () => {} });
  const {
    data: searchData,
    isLoading: searchLoading,
    error: searchError,
    revalidate: revalidateSearch,
  } = usePromise(async (q: string) => (await searchFragrances(q, 12)).results, [trimmed], {
    execute: trimmed.length > 0,
    onError: () => {},
  });
  const searchResults = trimmed ? (searchData ?? []) : [];
  const isLoading = wearingLoading || searchLoading;
  const loadWearing = async () => { await revalidateWearing(); };

  async function quickLog(fragranceId: string, label: string) {
    try {
      await logWearing({ fragranceId });
      await showToast({
        style: Toast.Style.Success,
        title: 'Logged Wearing Today',
        message: label,
      });
      await loadWearing();
    } catch (err) {
      await showFailureToast(err, { title: 'Could not log Wearing Today' });
    }
  }

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Pick from Cabinet or search any fragrance..."
    >
      {(wearingError && !wearing) || (searchError && searchResults.length === 0 && trimmed) ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not load fragrances"
          description={(searchError && trimmed ? searchError : wearingError)?.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => void (trimmed ? revalidateSearch() : revalidateWearing())}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={() => void openExtensionPreferences()} />
            </ActionPanel>
          }
        />
      ) : null}
      {wearing && wearing.today.length > 0 && (
        <List.Section title="Wearing Today">
          {wearing.today.map((entry) => (
            <List.Item
              key={entry.id}
              title={entry.fragrance.name}
              subtitle={entry.fragrance.brand.name}
              icon={entry.fragrance.imageUrl ?? Icon.CheckCircle}
              accessories={[{ text: entry.note ?? 'Logged today' }]}
            />
          ))}
        </List.Section>
      )}

      {searchResults.length > 0 ? (
        <List.Section title="Search Results">
          {searchResults.map((item) => (
            <List.Item
              key={item.id}
              title={item.name}
              subtitle={item.brand.name}
              icon={item.imageUrl ?? Icon.Droplets}
              actions={
                <ActionPanel>
                  <Action
                    title="Log Wearing Today"
                    icon={Icon.CheckCircle}
                    onAction={() => void quickLog(item.id, `${item.brand.name} · ${item.name}`)}
                  />
                  <Action.Push
                    title="Log with Note..."
                    icon={Icon.Pencil}
                    target={
                      <WearNoteForm
                        fragranceId={item.id}
                        fragranceLabel={`${item.brand.name} · ${item.name}`}
                        onLogged={() => void loadWearing()}
                      />
                    }
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : (
        <List.Section title="Cabinet Picks">
          {(wearing?.cabinetPicks ?? []).map((pick) => (
            <List.Item
              key={pick.id}
              title={pick.name}
              subtitle={pick.brand.name}
              icon={pick.imageUrl ?? Icon.Bookmark}
              actions={
                <ActionPanel>
                  <Action
                    title="Log Wearing Today"
                    icon={Icon.CheckCircle}
                    onAction={() => void quickLog(pick.id, `${pick.brand.name} · ${pick.name}`)}
                  />
                  <Action.Push
                    title="Log with Note..."
                    icon={Icon.Pencil}
                    target={
                      <WearNoteForm
                        fragranceId={pick.id}
                        fragranceLabel={`${pick.brand.name} · ${pick.name}`}
                        onLogged={() => void loadWearing()}
                      />
                    }
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
