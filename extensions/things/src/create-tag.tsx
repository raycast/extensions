import { showHUD } from '@raycast/api';
import { TagForm } from './tags/tag-form';
import { useTags } from './tags/use-tags';

export default function Command() {
  const { data, isLoading } = useTags();
  return <TagForm tags={data?.tags ?? []} isLoading={isLoading} onSaved={(name) => showHUD(`Created tag "${name}"`)} />;
}
