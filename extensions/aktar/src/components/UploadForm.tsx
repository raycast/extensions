import { Action, ActionPanel, Form, Icon, popToRoot, useNavigation } from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { useState } from "react";
import path from "node:path";
import { listDestinations } from "../api/client";
import { destinationIcon } from "../lib/format";
import { onlyFiles, uploadPaths } from "../lib/upload";
import { showAktarFailure } from "../lib/errors";
import { DELETE_AFTER_OPTIONS, parseExpiry, preferredExpiry } from "../lib/expiry";
import { canDeleteAfter, hasKeys, kindName } from "../lib/kinds";
import { canMakeShortLink } from "../lib/short-links";

/** The destination choice that leaves picking to Aktar's Use For rules. */
const AUTOMATIC = "automatic";

type Values = {
  files: string[];
  /** Optional new name for a single file; the extension is kept when left out. */
  name: string;
  destinationId: string;
  folder: string;
  /** Days as a string, "0" meaning never. */
  deleteAfter: string;
  /** A ShortLinkChoice. */
  shortLink: string;
};

type ShortLinkChoice = "destination" | "always" | "never";

const SHORT_LINK_CHOICES: { value: ShortLinkChoice; title: string }[] = [
  { value: "destination", title: "Destination's Setting" },
  { value: "always", title: "Make a Short Link" },
  { value: "never", title: "Original Link" },
];

type Props = {
  /** Preselects this destination and folder, e.g. when opened from the bucket browser. */
  destinationId?: string;
  prefix?: string;
  initialFiles?: string[];
  /** Called after a successful upload; the form pops itself instead of closing Raycast. */
  onUploaded?: () => void;
};

export function UploadForm({ destinationId, prefix, initialFiles, onUploaded }: Props) {
  const { pop } = useNavigation();
  const { data: destinations, isLoading } = useCachedPromise(listDestinations, [], {
    onError: (error) => {
      showAktarFailure(error, "Couldn't load destinations");
    },
  });
  // Opened for a bucket, the form uploads there; otherwise Aktar picks by Use For.
  const defaultDestination = destinationId ?? (destinations ? AUTOMATIC : undefined);
  const [chosenId, setChosenId] = useState<string | undefined>(destinationId);
  const chosen = (destinations ?? []).find((destination) => destination.id === (chosenId ?? defaultDestination));
  // WebDAV, SFTP and custom uploader destinations can't delete files after a while, so the choice is hidden for them.
  const deleteAfterAvailable = !chosen || canDeleteAfter(chosen);
  // A custom uploader's server names the file, so there's no folder to pick.
  const folderAvailable = !chosen || hasKeys(chosen);
  // Without a link shortener there's no short link to make, so the choice is hidden.
  const shortLinkAvailable = canMakeShortLink(chosen);

  const { handleSubmit, itemProps, setValidationError, values } = useForm<Values>({
    initialValues: {
      files: initialFiles ?? [],
      name: "",
      // "/" is the bucket root with files keeping their names; empty means the path template.
      folder: prefix === undefined ? "" : prefix || "/",
      // Aktar can't auto-delete into a chosen folder, so a preset folder starts at Never.
      deleteAfter: String(prefix === undefined ? preferredExpiry() : 0),
      shortLink: "destination",
    },
    validation: {
      files: (value) => (value && value.length > 0 ? undefined : "Pick at least one file"),
    },
    async onSubmit(values) {
      const { files } = await onlyFiles(values.files);
      if (files.length === 0) {
        await showAktarFailure(new Error("Folders can't be uploaded, only files."), "Nothing to upload");
        return false;
      }
      const target = (destinations ?? []).find((destination) => destination.id === values.destinationId);
      // A hidden Folder may still hold a value; it doesn't apply to a custom uploader.
      const folder = !target || hasKeys(target) ? values.folder.trim() : "";
      const automatic = values.destinationId === AUTOMATIC;
      if (folder && automatic) {
        setValidationError("folder", "Pick a destination instead of Automatic to upload into a folder.");
        return false;
      }
      setValidationError("folder", undefined);
      // A hidden Delete After still has its default value; it doesn't apply here.
      const expires = !target || canDeleteAfter(target) ? parseExpiry(values.deleteAfter) : 0;
      if (folder && expires) {
        setValidationError("deleteAfter", "Not available with a folder. Clear Folder or pick Never.");
        return false;
      }
      setValidationError("deleteAfter", undefined);
      const uploads = await uploadPaths(files, {
        // Automatic sends no destination, so Aktar's Use For rules (or its selected destination) decide.
        destinationId: automatic ? undefined : values.destinationId || undefined,
        // An empty folder means "use the destination's path template".
        prefix: folder ? folder : undefined,
        expires,
        filename: files.length === 1 ? uploadName(values.name, files[0]) : undefined,
        // A hidden Short Link may still hold a choice; it doesn't apply to a destination without a shortener.
        short:
          values.shortLink === "destination" || !canMakeShortLink(target) ? undefined : values.shortLink === "always",
      });
      if (uploads.length === 0) return false;
      if (onUploaded) {
        onUploaded();
        pop();
      } else {
        await popToRoot({ clearSearchBar: true });
      }
    },
  });

  const singleFile = values.files?.length === 1 ? path.basename(values.files[0]) : undefined;

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={prefix ? `Upload to ${prefix}` : undefined}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Upload" icon={Icon.Upload} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker title="Files" allowMultipleSelection canChooseDirectories={false} {...itemProps.files} />
      {singleFile && (
        <Form.TextField
          title="Name"
          placeholder={path.parse(singleFile).name}
          info="Optional. Uploads the file under this name instead. The file's extension is kept unless you type one. With the destination's path template, it becomes {filename}; in a folder, it's the file's name there."
          {...itemProps.name}
        />
      )}
      <Form.Dropdown
        id="destinationId"
        title="Destination"
        // Rendered only once destinations load, so the default one is preselected.
        key={defaultDestination ?? "loading"}
        defaultValue={defaultDestination}
        onChange={setChosenId}
        info="Automatic lets Aktar choose: each file goes to the destination whose Use For claims its type or extension, else to the one selected in Aktar. Use For needs Aktar for Mac 0.14.0 or Aktar for Windows 0.7.0; older versions use the selected destination."
      >
        <Form.Dropdown.Item value={AUTOMATIC} title="Automatic" icon={Icon.Wand} />
        {(destinations ?? []).map((destination) => (
          <Form.Dropdown.Item
            key={destination.id}
            value={destination.id}
            title={destination.isDefault ? `${destination.name} (Default)` : destination.name}
            icon={destinationIcon(destination)}
            keywords={[destination.providerName, kindName(destination.kind)]}
          />
        ))}
      </Form.Dropdown>
      {folderAvailable && (
        <Form.TextField
          title="Folder"
          placeholder="Optional, e.g. screenshots/2026"
          info="Leave empty to name files with the destination's path template, like a file dropped on Aktar. With a folder (or / for the bucket root), files keep their own names and are numbered instead of overwritten when a name is taken. Can't be combined with Delete After. Custom uploaders don't have it: their server names the files."
          {...itemProps.folder}
        />
      )}
      {deleteAfterAvailable && (
        <Form.Dropdown
          title="Delete After"
          info="Aktar deletes the files from your bucket after this time. Only works without a folder, and needs Aktar 0.5.0 for Mac or 0.1.2 for Windows with auto-delete set up for the destination (Delete after in Aktar's menu bar or tray panel). 3, 60, 90, 180, and 365 days need Aktar 0.25.0 for Mac or 0.19.0 for Windows. WebDAV, SFTP, and custom uploader destinations don't have it."
          {...itemProps.deleteAfter}
        >
          {DELETE_AFTER_OPTIONS.map((option) => (
            <Form.Dropdown.Item key={option.days} value={String(option.days)} title={option.title} />
          ))}
        </Form.Dropdown>
      )}
      {shortLinkAvailable && (
        <Form.Dropdown
          title="Short Link"
          info="Destination's Setting makes a short link when the destination has a link shortener set up in Aktar and its rules apply to the file. Make a Short Link always makes one with that shortener (the upload fails if the destination has none), and Original Link makes none. The short link is what gets copied. Hidden for a destination without a link shortener."
          {...itemProps.shortLink}
        >
          {SHORT_LINK_CHOICES.map((choice) => (
            <Form.Dropdown.Item key={choice.value} value={choice.value} title={choice.title} />
          ))}
        </Form.Dropdown>
      )}
    </Form>
  );
}

/**
 * The typed name with path separators removed, keeping the file's own
 * extension unless the name has one. Undefined when nothing was typed.
 */
function uploadName(typed: string, filePath: string) {
  const name = typed.replace(/[/\\]/g, "").trim();
  if (!name || /^\.+$/.test(name)) return undefined;
  return path.extname(name) ? name : `${name}${path.extname(filePath)}`;
}
