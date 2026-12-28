import { List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { MoveForm } from "./move-form";
import { getLatestDownloadAsync, withAccessToDownloadsFolder } from "./utils";

function MoveLatest() {
  const { data, isLoading, error } = usePromise(getLatestDownloadAsync);
  if (data) return <MoveForm paths={[data.path]} />;
  return (
    <List isLoading={isLoading}>
      <List.EmptyView title={error ? "Cannot Read Downloads" : "No Downloads Found"} />
    </List>
  );
}
export default withAccessToDownloadsFolder(MoveLatest);
