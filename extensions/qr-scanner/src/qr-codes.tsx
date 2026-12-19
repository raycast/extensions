import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchProps,
  LaunchType,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactNode } from "react";
import { COPY, DAY_MS } from "./constants";
import { EntryItem } from "./entry";
import { deleteEntry, loadHistory } from "./history";
import type { Entry, LaunchContext } from "./types";

const dayOf = (iso: string) => {
  const day = new Date(iso).toDateString();
  if (day === new Date().toDateString()) return COPY.today;
  if (day === new Date(Date.now() - DAY_MS).toDateString()) return COPY.yesterday;
  return new Date(iso).toLocaleDateString();
};

const groupByDay = (entries: Entry[]) =>
  entries.reduce<Record<string, Entry[]>>((groups, entry) => {
    const day = dayOf(entry.scannedAt);
    return { ...groups, [day]: [...(groups[day] ?? []), entry] };
  }, {});

const openSettings = <Action title="Open Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />;

const startScan = (
  <Action
    title="Scan QR Code"
    icon={Icon.Camera}
    onAction={() => launchCommand({ name: "scan", type: LaunchType.UserInitiated })}
  />
);

const Notice = ({ title, description, action }: { title: string; description: string; action: ReactNode }) => (
  <List.Item
    icon={Icon.Info}
    title={title}
    detail={<List.Item.Detail markdown={`**${title}**\n\n${description}`} />}
    actions={<ActionPanel>{action}</ActionPanel>}
  />
);

const Results = ({ entries }: { entries: Entry[] }) => (
  <List isShowingDetail>
    {entries.map((entry) => (
      <EntryItem key={entry.id} entry={entry} />
    ))}
  </List>
);

const History = () => {
  const { historySize, keep2fa } = getPreferenceValues<ExtensionPreferences>();
  const { data: entries = [], isLoading, revalidate } = usePromise(loadHistory);
  const historyOff = historySize === "0";

  const remove = async (id: string) => {
    await deleteEntry(id);
    revalidate();
  };

  return (
    <List isLoading={isLoading} isShowingDetail>
      {historyOff && (
        <Notice title={COPY.historyOffTitle} description={COPY.historyOffDescription} action={openSettings} />
      )}
      {!historyOff && !isLoading && entries.length === 0 && (
        <Notice title={COPY.emptyTitle} description={COPY.emptyDescription} action={startScan} />
      )}
      {Object.entries(groupByDay(entries)).map(([day, dayEntries]) => (
        <List.Section key={day} title={day}>
          {dayEntries.map((entry) => (
            <EntryItem key={entry.id} entry={entry} onDelete={() => remove(entry.id)} />
          ))}
        </List.Section>
      ))}
      {!historyOff && !keep2fa && (
        <Notice title={COPY.otpOffTitle} description={COPY.otpOffDescription} action={openSettings} />
      )}
    </List>
  );
};

const Command = ({ launchContext }: LaunchProps<{ launchContext: LaunchContext }>) =>
  launchContext?.entries ? <Results entries={launchContext.entries} /> : <History />;

export default Command;
