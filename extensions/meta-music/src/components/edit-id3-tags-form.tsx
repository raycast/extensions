import { Action, ActionPanel, Detail, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";

import { parseError } from "@/utils/error";
import { getFileNameFromPath, normalizeFileName } from "@/utils/files";
import { AudioTags, isPositiveInteger, readTags, writeTags } from "@/utils/tags";
import { useState } from "react";

export interface EditID3TagsProps {
  file: string;
  /** Called with the path of the file when its tags have been saved. */
  onSaved?: (file: string) => void;
}

export const EditID3Tags = ({ file, onSaved }: EditID3TagsProps) => {
  const navigationTitle = normalizeFileName(getFileNameFromPath(file));
  const {
    data: tags,
    error,
    isLoading,
    revalidate,
  } = usePromise(readTags, [file], {
    failureToastOptions: { title: "Failed to read tags 😥" },
  });

  if (error && !isLoading) {
    return (
      <Detail
        navigationTitle={navigationTitle}
        markdown={`# Failed to read tags 😥\n\n${parseError(error)}`}
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      />
    );
  }

  if (!tags) {
    return <Form isLoading={isLoading} navigationTitle={navigationTitle} />;
  }

  return <EditTagsForm file={file} tags={tags} onSaved={onSaved} />;
};

interface EditTagsFormProps extends EditID3TagsProps {
  tags: AudioTags;
}

const EditTagsForm = ({ file, tags, onSaved }: EditTagsFormProps) => {
  const { pop } = useNavigation();
  const [isLoading, setIsLoading] = useState(false);

  const { handleSubmit, itemProps } = useForm<AudioTags>({
    async onSubmit(values) {
      setIsLoading(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Updating tags" });

      try {
        // Only the edited fields are written, so the other tags stay as they are.
        const changed = Object.fromEntries(
          Object.entries(values).filter(([key, value]) => value !== tags[key as keyof AudioTags]),
        ) as Partial<AudioTags>;

        await writeTags(file, changed);

        toast.style = Toast.Style.Success;
        toast.title = "Successfully updated tags 🎉";

        onSaved?.(file);
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to update tags 😥";
        toast.message = parseError(error);
      } finally {
        setIsLoading(false);
      }
    },
    initialValues: tags,
    validation: {
      albumArtist: (value) => {
        if (value) {
          const artists = value.split(";");
          if (artists.some((artist) => artist.trim().length === 0)) {
            return "Please enter a valid artist";
          }
        }
      },
      year: isValidNumberValidation,
      trackNumber: isValidNumberValidation,
      trackTotal: isValidNumberValidation,
      discNumber: isValidNumberValidation,
      discTotal: isValidNumberValidation,
    },
  });

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={normalizeFileName(getFileNameFromPath(file))}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Update Tags" onSubmit={handleSubmit} icon={Icon.Upload} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Artist" placeholder="Artist" autoFocus {...itemProps.artist} />
      <Form.TextField title="Title" placeholder="Title" {...itemProps.title} />
      <Form.TextField title="Album" placeholder="Album" {...itemProps.album} />
      <Form.TextField
        title="Album Artist"
        placeholder="Album Artist"
        info="Values should be separated by a semicolon"
        {...itemProps.albumArtist}
      />
      <Form.TextField
        title="Composer"
        placeholder="Composer"
        info="Values should be separated by a semicolon"
        {...itemProps.composer}
      />
      <Form.TextField
        title="Genre"
        placeholder="Genre"
        info="Values should be separated by a semicolon"
        {...itemProps.genre}
      />
      <Form.TextField title="Year" placeholder="Year" {...itemProps.year} />
      <Form.TextField title="Track Number" placeholder="Track Number" {...itemProps.trackNumber} />
      <Form.TextField title="All Tracks" placeholder="All Tracks" {...itemProps.trackTotal} />
      <Form.TextField title="Disc Number" placeholder="Disc Number" {...itemProps.discNumber} />
      <Form.TextField title="All Discs" placeholder="All Discs" {...itemProps.discTotal} />
      <Form.TextArea title="Comments" placeholder="Comments" {...itemProps.comment} />
    </Form>
  );
};

function isValidNumberValidation(value: string | undefined) {
  if (value && value.trim() !== "" && !isPositiveInteger(value)) {
    return "Please enter a positive whole number";
  }
}
