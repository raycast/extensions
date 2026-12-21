import { useVisibleHAStates } from "@components/hooks";
import { getIcon } from "@components/state/utils";
import { toggleSelection, useWidgetSelection } from "@components/widget/selection";
import { State } from "@lib/haapi";
import { getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Icon, List } from "@raycast/api";

export default function WidgetEntitiesCommand() {
  const { states, error, isLoading } = useVisibleHAStates();
  const [selected, setSelected] = useWidgetSelection("entities");
  const chosen = selected.flatMap((id) => states?.find((s) => s.entity_id === id) ?? []);
  const others = states?.filter((s) => !selected.includes(s.entity_id));

  const item = (s: State) => {
    const isChosen = selected.includes(s.entity_id);
    return (
      <List.Item
        key={s.entity_id}
        title={getFriendlyName(s)}
        subtitle={s.entity_id}
        keywords={s.entity_id.split(/[._]/)}
        icon={getIcon(s)}
        accessories={isChosen ? [{ icon: Icon.CheckCircle }] : undefined}
        actions={
          <ActionPanel>
            <Action
              title={isChosen ? "Remove from Widget" : "Add to Widget"}
              icon={isChosen ? Icon.MinusCircle : Icon.PlusCircle}
              onAction={() => setSelected(toggleSelection(selected, s.entity_id))}
            />
            {selected.length > 0 && (
              <Action title="Remove All from Widget" icon={Icon.Trash} onAction={() => setSelected([])} />
            )}
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search entities for the Entities widget">
      {error && <List.EmptyView title="Can't reach Home Assistant" description={error.message} />}
      <List.Section title="In Widget" subtitle="The widget shows up to 12">
        {chosen.map(item)}
      </List.Section>
      <List.Section title="Entities">{others?.map(item)}</List.Section>
    </List>
  );
}
