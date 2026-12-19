import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { withToast } from "./lib/actions";
import { parseLocal } from "./lib/dates";
import { pluralize } from "./lib/format";
import { privateFeaturesEnabled, remctl } from "./lib/remctl";
import { mutate } from "./lib/store";
import { withRemctl } from "./components/SetupScreen";

type Template = {
  id: number;
  name: string;
  itemCount: number;
  sectionCount: number;
  modifiedDate?: string;
  badgeEmblem?: string;
};
type TemplateItem = {
  id: number;
  title: string;
  tags?: string[];
  flagged?: boolean;
  priority?: string;
  displayDate?: string;
};
type TemplateInfo = Template & { items: TemplateItem[]; sections: { name?: string; title?: string }[] };

const emoji = (badge?: string) => {
  try {
    return badge ? (JSON.parse(badge) as { Emoji?: string }).Emoji : undefined;
  } catch {
    return undefined;
  }
};

/** Saved Reminders templates: preview, apply as a new list, or delete. */
function Command() {
  const [showDetail, setShowDetail] = useCachedState("templates-detail", true);
  const { data, isLoading, revalidate } = useCachedPromise(() => remctl<Template[]>(["templates"]), [], {
    keepPreviousData: true,
  });
  const canWrite = privateFeaturesEnabled();
  return (
    <List isLoading={isLoading} isShowingDetail={showDetail && !!data?.length} searchBarPlaceholder="Search templates">
      <List.EmptyView
        icon={Icon.CopyClipboard}
        title="No templates"
        description="Save a list as a template from My Lists."
      />
      {(data ?? []).map((template) => (
        <List.Item
          key={template.id}
          icon={emoji(template.badgeEmblem) ?? { source: Icon.CopyClipboard, tintColor: Color.Purple }}
          title={template.name}
          accessories={
            showDetail
              ? undefined
              : [
                  { text: pluralize(template.itemCount, "item") },
                  ...(template.modifiedDate ? [{ date: parseLocal(template.modifiedDate) }] : []),
                ]
          }
          detail={showDetail ? <TemplateDetail id={template.id} /> : undefined}
          actions={
            <ActionPanel>
              {canWrite ? (
                <Action
                  title="Create List from Template"
                  icon={Icon.Wand}
                  onAction={() =>
                    withToast({ progress: "Creating list…", success: `Created a list from “${template.name}”` }, () =>
                      mutate(() => remctl(["template-apply", "--template-id", String(template.id), "--private"])),
                    )
                  }
                />
              ) : null}
              <Action
                title={showDetail ? "Hide Contents" : "Show Contents"}
                icon={Icon.AppWindowSidebarLeft}
                shortcut={{ modifiers: ["cmd"], key: "i" }}
                onAction={() => setShowDetail(!showDetail)}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
              {canWrite ? (
                <Action
                  title="Delete Template"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    if (
                      !(await confirmAlert({
                        title: `Delete template “${template.name}”?`,
                        message: "Lists you made from it stay.",
                        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                      }))
                    )
                      return;
                    await withToast({ progress: "Deleting…", success: "Template deleted" }, async () => {
                      await remctl(["template-delete", "--template-id", String(template.id), "--private", "--force"]);
                      revalidate();
                    });
                  }}
                />
              ) : null}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function TemplateDetail({ id }: { id: number }) {
  const { data, isLoading } = useCachedPromise(
    (templateId: number) => remctl<TemplateInfo>(["template-info", "--template-id", String(templateId)]),
    [id],
  );
  const markdown = data
    ? [
        `## ${data.name}`,
        "",
        data.items
          .map(
            (item) =>
              `☐  ${item.title}${item.tags?.length ? `  \`#${item.tags.join(" #")}\`` : ""}${item.flagged ? "  ⚑" : ""}`,
          )
          .join("  \n"),
      ].join("\n")
    : "";
  return (
    <List.Item.Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        data ? (
          <List.Item.Detail.Metadata>
            <List.Item.Detail.Metadata.Label title="Reminders" text={String(data.itemCount)} />
            <List.Item.Detail.Metadata.Label title="Sections" text={String(data.sectionCount)} />
            {data.modifiedDate ? (
              <List.Item.Detail.Metadata.Label
                title="Modified"
                text={parseLocal(data.modifiedDate)?.toLocaleDateString()}
              />
            ) : null}
          </List.Item.Detail.Metadata>
        ) : undefined
      }
    />
  );
}

export default withRemctl(Command);
