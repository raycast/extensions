import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { CachedRecordDetail, CopyActions, RecordMetadata, RelatedActions, staffTarget } from "../views/record";
import { UpdateYcCli } from "../views/updater";
import { ExportCsvActions } from "./csv-actions";
import { detailsGroup, type RecordModel } from "./model";
import { heldRecord } from "./record-cache";

type RecordListItemProps = {
  model: RecordModel;
  isShowingDetail: boolean;
  toggleDetail: () => void;
};

// One search result. Enter opens the record inside Raycast from what the
// session already holds, with no CLI call (a staff row fetches the profile).
export function RecordListItem({ model, isShowingDetail, toggleDetail }: RecordListItemProps) {
  // The sidebar and actions show everything held for this record, not only
  // what this row's search returned. The row's own title and accessories stay.
  const display = heldRecord(model);
  const [showMetadata, setShowMetadata] = useCachedState(`show-details-${detailsGroup(model.kind)}`, true);
  const target = model.kind === "staff" ? staffTarget(model) : <CachedRecordDetail model={model} />;
  return (
    <List.Item
      icon={model.icon}
      title={model.title}
      subtitle={isShowingDetail ? undefined : model.subtitle}
      accessories={isShowingDetail ? undefined : model.accessories}
      detail={
        isShowingDetail ? (
          <List.Item.Detail
            markdown={display.markdown}
            metadata={
              showMetadata ? (
                <RecordMetadata M={List.Item.Detail.Metadata} metadata={display.metadata} url={display.url} />
              ) : undefined
            }
          />
        ) : undefined
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.Push title={model.viewTitle} icon={Icon.Eye} target={target} />
            <Action.OpenInBrowser title="Open on Bookface" url={model.url} />
            <Action
              title={isShowingDetail ? "Hide Sidebar" : "Show Sidebar"}
              icon={Icon.AppWindowSidebarRight}
              shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
              onAction={toggleDetail}
            />
            {isShowingDetail ? (
              <Action
                title={showMetadata ? "Hide Details" : "Show Details"}
                icon={Icon.AlignLeft}
                shortcut={{ modifiers: ["cmd", "shift"], key: "y" }}
                onAction={() => setShowMetadata((v) => !v)}
              />
            ) : null}
          </ActionPanel.Section>
          <RelatedActions related={display.related} partners={display.partners} />
          <ActionPanel.Section>
            <CopyActions model={display} />
            <ExportCsvActions />
            <Action.Push
              title="Update YC CLI"
              icon={Icon.Download}
              target={<UpdateYcCli />}
              shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
