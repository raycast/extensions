import { List } from "@raycast/api";
import { useProjects } from "./components/environments";
import { ErrorView } from "./components/errors";
import { SecretForm } from "./components/secret-form";

export default function SaveSecret() {
  const { data, error, isLoading, revalidate } = useProjects();
  if (error && !isLoading) {
    return (
      <List searchBarPlaceholder="Save Secret">
        <ErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }
  return <SecretForm projects={data ?? []} isLoading={isLoading} />;
}
