import { Action, ActionPanel, Form, Icon, Toast, getSelectedFinderItems, open } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";

import {
  clipboardImagePath,
  filesToImport,
  removeImportedCopies,
  removeWaitingClipboardImages,
  returnUnimported,
} from "./api/export";
import { type Album, libraryHoldsOriginal, userAlbums } from "./api/library";
import { systemLocale } from "./api/locale";
import { counted, ignore, importable, photosId, sortChoices } from "./api/model";
import { type ImportResult, type ImportTarget, importIntoPhotos, importTarget, revealInPhotos } from "./api/photos-app";
import { readClipboardForImport } from "./api/system";
import { messageOf, runWithToast, showActionFailure } from "./failure";

/** How long an import with the duplicate check runs before the toast says Photos may be asking about one. */
const DUPLICATE_HINT_MS = 8000;
const PHOTOS_APP = "/System/Applications/Photos.app";

type Source = { from: "finder" | "clipboard" | "none"; files: string[]; skipped: number };

const NOTHING: Source = { from: "none", files: [], skipped: 0 };

/**
 * What to import: the files selected in Finder when Finder was in front, else the clipboard's files
 * or image. A source with nothing Photos can import gives way to the next, and is shown only when
 * no source has anything, so its skipped files can be explained.
 */
async function findSource(): Promise<Source> {
  const selected = await getSelectedFinderItems().catch(() => []);
  const finder: Source = { from: "finder", ...importable(selected.map((item) => item.path)) };
  if (finder.files.length > 0) return finder;
  removeWaitingClipboardImages();
  const clipboard = await readClipboardForImport(clipboardImagePath()).catch(() => ({ files: [], image: undefined }));
  const copied: Source = {
    from: "clipboard",
    ...importable(clipboard.image ? [clipboard.image] : clipboard.files),
  };
  if (copied.files.length > 0) return copied;
  return [finder, copied].find((source) => source.skipped > 0) ?? NOTHING;
}

const FROM: Record<Source["from"], string> = {
  finder: "The files selected in Finder",
  clipboard: "The clipboard",
  none: "Choose the photos and videos to import",
};

function describe(source: Source): string {
  if (source.skipped === 0) return FROM[source.from];
  return `${FROM[source.from]}: ${counted(source.skipped, "file")} Photos can't import left out`;
}

async function readAlbums() {
  const [albums, locale] = await Promise.all([userAlbums(), systemLocale()]);
  return { albums: sortChoices(albums, locale), locale };
}

/** Import to Photos: a form, so what goes into the library, and where, is seen before anything is written. */
export default function Command() {
  const { data: source, isLoading: finding } = usePromise(findSource, []);
  const {
    data: read,
    isLoading: readingAlbums,
    revalidate: readAlbumsAgain,
  } = usePromise(readAlbums, [], {
    onError: ignore,
  });
  // Albums made by an import here: in the list at once, though Photos writes its database a moment later.
  const [made, setMade] = useState<Album[]>([]);
  const albums = useMemo(() => {
    if (!read) return made.length > 0 ? made : undefined;
    const missing = made.filter((album) => !read.albums.some((known) => known.uuid === album.uuid));
    return missing.length > 0 ? sortChoices([...read.albums, ...missing], read.locale) : read.albums;
  }, [read, made]);
  const [files, setFiles] = useState<string[]>([]);
  const [storedAlbum, setAlbum] = useCachedState("import-album", "none");
  const [albumName, setAlbumName] = useState("");
  const [skipDuplicateCheck, setSkipDuplicateCheck] = useState(false);
  const [errors, setErrors] = useState<{ files?: string; albumName?: string }>({});

  useEffect(() => {
    if (source) setFiles(source.files);
  }, [source]);

  // An album remembered from the last import that is gone since reads as none.
  const album =
    storedAlbum === "none" || storedAlbum === "new" || albums?.some((known) => known.uuid === storedAlbum)
      ? storedAlbum
      : "none";

  async function submit() {
    const { files: chosen, skipped } = importable(files);
    if (chosen.length === 0) {
      setErrors({ files: files.length > 0 ? "Photos can't import these files" : "Choose photos or videos" });
      return;
    }
    let target: ImportTarget;
    try {
      target = importTarget(album, albumName);
    } catch (error) {
      setErrors({ albumName: messageOf(error) });
      return;
    }
    const into = target.mode === "new" ? target.target : albums?.find((known) => known.uuid === album)?.title;
    await runWithToast(
      {
        progress: `Importing ${counted(chosen.length, "item")}…`,
        failure: "Couldn't import into Photos",
        key: "import",
      },
      async (toast) => {
        // Photos asks in its own window about a duplicate, and the import waits for the answer.
        const hint = skipDuplicateCheck
          ? undefined
          : setTimeout(() => {
              toast.message = "If Photos found a duplicate, it's asking in its window";
              toast.primaryAction = { title: "Show Photos", onAction: () => void open(PHOTOS_APP) };
            }, DUPLICATE_HINT_MS);
        try {
          const paths = filesToImport(chosen);
          setFiles(paths);
          let result: ImportResult;
          try {
            result = await importIntoPhotos(paths, { ...target, skipDuplicateCheck });
          } catch (error) {
            setFiles(returnUnimported(paths));
            throw error;
          }
          const { items, album: madeAlbum } = result;
          if (items.length === 0) {
            setFiles(returnUnimported(paths));
            const message = skipDuplicateCheck ? undefined : "Photos may already have these items";
            return { style: Toast.Style.Failure, title: "Nothing Imported", message };
          }
          // A library that keeps its own copy needs the clipboard image no longer; one that points at it does.
          if (libraryHoldsOriginal(items[0])) removeImportedCopies(paths);
          if (madeAlbum && target.mode === "new") {
            // The album now exists: a second import goes into it, not into another album of the same name.
            setMade((current) => [...current, { id: 0, uuid: madeAlbum, title: target.target }]);
            setAlbum(madeAlbum);
            setAlbumName("");
            readAlbumsAgain();
          }
          // Done: submitting again would import the same files twice.
          setFiles([]);
          return {
            title: `Imported ${counted(items.length, "item")}`,
            message:
              [into && `Into ${into}`, skipped > 0 && `${counted(skipped, "file")} Photos can't import left out`]
                .filter(Boolean)
                .join(" · ") || undefined,
            primaryAction: {
              title: "Show in Photos",
              onAction: () =>
                void revealInPhotos(photosId(items[0])).catch((e) => showActionFailure(e, "Couldn't open Photos")),
            },
          };
        } finally {
          clearTimeout(hint);
        }
      },
    );
  }

  return (
    <Form
      isLoading={finding || readingAlbums}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Import to Photos" icon={Icon.Download} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="From"
        text={finding ? "Looking at Finder and the clipboard…" : describe(source ?? NOTHING)}
      />
      <Form.FilePicker
        id="files"
        title="Files"
        allowMultipleSelection
        canChooseDirectories={false}
        value={files}
        error={errors.files}
        onChange={(value) => {
          setFiles(value);
          setErrors((current) => ({ ...current, files: undefined }));
        }}
      />
      <Form.Dropdown id="album" title="Album" value={album} onChange={setAlbum}>
        <Form.Dropdown.Item value="none" title="None" icon={Icon.Minus} />
        <Form.Dropdown.Item value="new" title="New Album…" icon={Icon.Plus} />
        {albums && albums.length > 0 ? (
          <Form.Dropdown.Section title="Albums">
            {albums.map((known) => (
              <Form.Dropdown.Item key={known.uuid} value={known.uuid} title={known.title} icon={Icon.Layers} />
            ))}
          </Form.Dropdown.Section>
        ) : null}
      </Form.Dropdown>
      {album === "new" ? (
        <Form.TextField
          id="albumName"
          title="Album Name"
          placeholder="Album name"
          value={albumName}
          error={errors.albumName}
          onChange={(value) => {
            setAlbumName(value);
            setErrors((current) => ({ ...current, albumName: undefined }));
          }}
        />
      ) : null}
      <Form.Checkbox
        id="skipDuplicateCheck"
        title="Duplicates"
        label="Import duplicates without asking"
        info="Off: Photos checks whether it already has each item, and asks in its own window when it does."
        value={skipDuplicateCheck}
        onChange={setSkipDuplicateCheck}
      />
    </Form>
  );
}
