import React from "react";
import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";

import { getTags, setMovieTags } from "@/lib/hooks/useRadarrAPI";
import { formatMovieTitle } from "@/lib/utils/formatting";
import type { RadarrInstance } from "@/lib/types/config";
import type { Movie } from "@/lib/types/movie";

interface EditMovieTagsFormProps {
  movie: Movie;
  instance: RadarrInstance;
  onSaved: () => void;
}

export default function EditMovieTagsForm({ movie, instance, onSaved }: EditMovieTagsFormProps) {
  const { pop } = useNavigation();
  const {
    data: tags = [],
    isLoading,
    error,
    revalidate,
  } = usePromise(getTags, [instance], {
    failureToastOptions: { title: "Could Not Load Tags" },
  });

  const handleSubmit = async (values: { tags?: string[] }) => {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving tags" });
    try {
      await setMovieTags(instance, movie.id, (values.tags ?? []).map(Number));
      toast.style = Toast.Style.Success;
      toast.title = "Tags Updated";
      toast.message = formatMovieTitle(movie);
      onSaved();
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to Update Tags";
      toast.message = error instanceof Error ? error.message : "Unknown error occurred";
    }
  };

  const canSave = !isLoading && !error && tags.length > 0;

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={`Tags: ${formatMovieTitle(movie)}`}
      actions={
        <ActionPanel>
          {canSave && <Action.SubmitForm title="Save Tags" icon={Icon.Tag} onSubmit={handleSubmit} />}
          {error && <Action title="Retry" icon={Icon.RotateClockwise} onAction={revalidate} />}
        </ActionPanel>
      }
    >
      {error ? (
        <Form.Description title="Error" text={`Could not load tags from ${instance.name}: ${error.message}`} />
      ) : !isLoading && tags.length === 0 ? (
        <Form.Description text="No tags exist on this Radarr instance yet. Create them in Radarr under Settings → Tags." />
      ) : (
        <Form.TagPicker id="tags" title="Tags" defaultValue={movie.tags.map(String)}>
          {tags.map(tag => (
            <Form.TagPicker.Item key={tag.id} value={tag.id.toString()} title={tag.label} icon={Icon.Tag} />
          ))}
        </Form.TagPicker>
      )}
    </Form>
  );
}
