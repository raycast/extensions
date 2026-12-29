import React, { useEffect, useState } from "react";
import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";

import { getTags, setMovieTags } from "@/lib/hooks/useRadarrAPI";
import { formatMovieTitle } from "@/lib/utils/formatting";
import type { RadarrInstance } from "@/lib/types/config";
import type { Movie, Tag } from "@/lib/types/movie";

interface EditMovieTagsFormProps {
  movie: Movie;
  instance: RadarrInstance;
  onSaved: () => void;
}

export default function EditMovieTagsForm({ movie, instance, onSaved }: EditMovieTagsFormProps) {
  const { pop } = useNavigation();
  const [tags, setTags] = useState<Tag[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    getTags(instance)
      .then(setTags)
      .finally(() => setIsLoading(false));
  }, [instance]);

  const handleSubmit = async (values: { tags: string[] }) => {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving tags" });
    try {
      await setMovieTags(instance, movie.id, values.tags.map(Number));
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

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={`Tags: ${formatMovieTitle(movie)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Tags" icon={Icon.Tag} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {!isLoading && tags.length === 0 ? (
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
