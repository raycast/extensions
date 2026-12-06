import { showHUD } from "@raycast/api";
import { TagForm } from "./tag-form";
import { useTags } from "./use-tags";

export default function Command() {
  const { data, isLoading } = useTags();
  return <TagForm tags={data?.tags ?? []} isLoading={isLoading} onSaved={(name) => showHUD(`Created tag "${name}"`)} />;
}
