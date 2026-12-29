import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { MoveForm } from "./move-form";
import { getLatestDownloadAsync, withAccessToDownloadsFolder } from "./utils";

function MoveLatest() {
  const { data, isLoading, error, revalidate } = usePromise(getLatestDownloadAsync);
  if (error)
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          title="Cannot Read Downloads"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.RotateAntiClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  if (data) return <MoveForm paths={[data.path]} />;
  return (
    <List isLoading={isLoading}>
      <List.EmptyView title="No Downloads Found" />
    </List>
  );
}
export default withAccessToDownloadsFolder(MoveLatest);
