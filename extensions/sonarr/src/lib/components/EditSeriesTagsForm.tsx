import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getTags, setSeriesTags } from "@/lib/hooks/useSonarrAPI";
import type { SonarrInstance } from "@/lib/types/instance";
import type { SeriesFull } from "@/lib/types/series";
import { formatSeriesTitle } from "@/lib/utils/formatting";

interface EditSeriesTagsFormProps {
  series: SeriesFull;
  instance: SonarrInstance;
  onSaved: () => void;
}

export default function EditSeriesTagsForm({ series, instance, onSaved }: EditSeriesTagsFormProps) {
  const { pop } = useNavigation();
  const title = formatSeriesTitle(series.title, series.year);
  const {
    data: tags = [],
    isLoading,
    error,
    revalidate,
  } = usePromise(getTags, [instance], {
    failureToastOptions: { title: "Could not load tags" },
  });

  async function handleSubmit(values: { tags?: string[] }) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving tags" });
    try {
      await setSeriesTags(instance, series.id, (values.tags ?? []).map(Number));
      toast.style = Toast.Style.Success;
      toast.title = "Tags updated";
      toast.message = title;
      onSaved();
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to update tags";
      toast.message = error instanceof Error ? error.message : "Unknown error";
    }
  }

  const canSave = !isLoading && !error && tags.length > 0;

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={`Tags: ${title}`}
      actions={
        <ActionPanel>
          {canSave && <Action.SubmitForm title="Save Tags" icon={Icon.Tag} onSubmit={handleSubmit} />}
          {error && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
        </ActionPanel>
      }
    >
      {error ? (
        <Form.Description title="Error" text={`Could not load tags from ${instance.name}: ${error.message}`} />
      ) : !isLoading && tags.length === 0 ? (
        <Form.Description text="No tags exist on this Sonarr instance yet. Create them in Sonarr under Settings → Tags." />
      ) : (
        <Form.TagPicker id="tags" title="Tags" defaultValue={series.tags.map(String)}>
          {tags.map((tag) => (
            <Form.TagPicker.Item key={tag.id} value={tag.id.toString()} title={tag.label} icon={Icon.Tag} />
          ))}
        </Form.TagPicker>
      )}
    </Form>
  );
}
