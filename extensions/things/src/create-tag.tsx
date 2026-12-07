import { TagForm } from './tags/tag-form';
import { useTags } from './tags/use-tags';

export default function Command() {
  const { data, isLoading, revalidate } = useTags();
  // TagForm shows the success toast and this command stays open, so refresh the tags to keep the duplicate check current.
  return <TagForm tags={data?.tags ?? []} isLoading={isLoading} onSaved={revalidate} />;
}
