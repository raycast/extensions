import { Action, ActionPanel, Alert, confirmAlert, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { mergeTag } from "./things";
import { descendantIds, plural, sortRows, withAncestors, type Tag, type TagRow } from "./tags";

// Pick the tag `source` merges into. The source and its descendants can't be targets.
export function MergePicker({ source, tags, onMerged }: { source: TagRow; tags: Tag[]; onMerged: () => void }) {
  const { pop } = useNavigation();
  const excluded = new Set([source.id, ...descendantIds(tags, source.id)]);
  const targets = sortRows(withAncestors(tags), "name").filter((t) => !excluded.has(t.id));

  async function merge(target: TagRow) {
    const lines = [`${plural(source.count, "item")} will be tagged "${target.name}" instead.`];
    if (source.childCount) lines.push(`${plural(source.childCount, "child tag")} will move under "${target.name}".`);
    lines.push(`"${source.name}" will then be deleted.`);
    const confirmed = await confirmAlert({
      title: `Merge "${source.name}" into "${target.name}"?`,
      message: lines.join("\n"),
      icon: Icon.Shuffle,
      primaryAction: { title: "Merge", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Merging tags" });
    try {
      await mergeTag(source.id, target.id);
      toast.style = Toast.Style.Success;
      toast.title = `Merged "${source.name}" into "${target.name}"`;
      onMerged();
      pop();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't merge tags" });
      onMerged(); // a failure part-way can still have changed things
    }
  }

  return (
    <List navigationTitle={`Merge ${source.name} into…`} searchBarPlaceholder="Search target tag">
      {targets.map((t) => (
        <List.Item
          key={t.id}
          icon={Icon.Tag}
          title={t.name}
          subtitle={t.ancestors.join(" > ")}
          keywords={t.ancestors}
          accessories={[{ icon: Icon.CheckCircle, text: plural(t.count, "item") }]}
          actions={
            <ActionPanel>
              <Action
                title={`Merge into ${t.name}`}
                icon={Icon.Shuffle}
                style={Action.Style.Destructive}
                onAction={() => merge(t)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
