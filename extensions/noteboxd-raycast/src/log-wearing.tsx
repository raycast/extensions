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
  type FragranceCard,
  type WearingResponse,
  getWearingToday,
  logWearing,
  searchFragrances,
} from './lib/api';
import { showFailureToast } from './lib/toast';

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
      await showFailureToast('Could not log Wearing Today', err);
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
  const [wearing, setWearing] = useState<WearingResponse | null>(null);
  const [searchResults, setSearchResults] = useState<FragranceCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  async function loadWearing() {
    setIsLoading(true);
    try {
      const res = await getWearingToday(true);
      setWearing(res);
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: 'Could not load Cabinet picks',
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadWearing();
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await searchFragrances(q, 12);
        if (!cancelled) setSearchResults(res.results);
      } catch {
        // ignore transient search errors while typing
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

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
      await showFailureToast('Could not log Wearing Today', err);
    }
  }

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Pick from Cabinet or search any fragrance..."
    >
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
