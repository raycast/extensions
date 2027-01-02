import { usePromise } from "@raycast/utils";
import { AssignmentList } from "./components/assignment-list";
import { ErrorState } from "./components/error-state";
import { accessToken } from "./lib/auth";
import { api } from "./lib/config";

export default function Assignments() {
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const client = api(await accessToken());
      return client.assignments(await client.courses());
    },
    [],
    { onError: () => undefined },
  );
  const assignments = error ? undefined : data;
  return (
    <AssignmentList
      items={assignments?.items ?? []}
      failures={assignments?.failures}
      isLoading={isLoading}
      refresh={revalidate}
      errorView={!isLoading && error ? <ErrorState message={error.message} refresh={revalidate} /> : undefined}
    />
  );
}
