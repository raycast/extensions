import { Action, ActionPanel, Form, Icon, List, Toast, showToast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";

import { type Album, albumsHolding, userAlbums } from "./api/library";
import { systemLocale } from "./api/locale";
import { type Asset, albumName, sortChoices } from "./api/model";
import { addToAlbum, addToNewAlbum } from "./api/photos-app";
import { recordAlbum, useEdit } from "./edits";
import { messageOf, runWithToast } from "./failure";

/** The user's albums in their language's order, and those that already hold the item. */
async function readAlbums(asset: Asset): Promise<{ albums: Album[]; holding: string[] }> {
  const [albums, holding, locale] = await Promise.all([userAlbums(), albumsHolding(asset), systemLocale()]);
  return { albums: sortChoices(albums, locale), holding };
}

/** Add to Album: the user's albums, those already holding the item checked, and New Album. */
export function AlbumPicker({ asset }: { asset: Asset }) {
  const { pop } = useNavigation();
  const { data, isLoading } = usePromise(readAlbums, [asset]);
  const { albums: added } = useEdit(asset.uuid);
  const holding = useMemo(
    () => new Set([...(data?.holding ?? []), ...(added ?? []).map((album) => album.uuid)]),
    [data, added],
  );

  async function add(album: Album) {
    if (holding.has(album.uuid)) {
      await showToast({ style: Toast.Style.Success, title: "Already in Album", message: album.title });
      return;
    }
    await runWithToast(
      { progress: "Adding to Album…", failure: "Couldn't add to the album", key: `album ${asset.uuid}` },
      async () => {
        await addToAlbum(asset.id, album.uuid);
        recordAlbum(asset.uuid, { uuid: album.uuid, title: album.title });
        pop();
        return { title: "Added to Album", message: album.title };
      },
    );
  }

  return (
    <List isLoading={isLoading} navigationTitle="Add to Album" searchBarPlaceholder="Search your albums…">
      <List.Section>
        <List.Item
          title="New Album…"
          icon={Icon.Plus}
          actions={
            <ActionPanel>
              <Action.Push title="New Album" icon={Icon.Plus} target={<NewAlbumForm asset={asset} onAdded={pop} />} />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Albums">
        {data?.albums.map((album) => (
          <List.Item
            key={album.uuid}
            title={album.title}
            icon={Icon.Layers}
            accessories={holding.has(album.uuid) ? [{ icon: Icon.Check, tooltip: "Already in this album" }] : []}
            actions={
              <ActionPanel>
                <Action title="Add to Album" icon={Icon.Plus} onAction={() => add(album)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

/** A new album with the item in it; `onAdded` leaves the picker too. */
function NewAlbumForm({ asset, onAdded }: { asset: Asset; onAdded: () => void }) {
  const { pop } = useNavigation();
  const [nameError, setNameError] = useState<string>();

  async function submit({ name }: { name: string }) {
    let title: string;
    try {
      title = albumName(name);
    } catch (error) {
      setNameError(messageOf(error));
      return;
    }
    await runWithToast(
      { progress: "Making the Album…", failure: "Couldn't make the album", key: `album ${asset.uuid}` },
      async () => {
        const uuid = await addToNewAlbum(asset.id, title);
        if (uuid) recordAlbum(asset.uuid, { uuid, title });
        pop();
        onAdded();
        return { title: "Added to New Album", message: title };
      },
    );
  }

  return (
    <Form
      navigationTitle="New Album"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Make Album and Add" icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Album name"
        error={nameError}
        onChange={() => setNameError(undefined)}
        autoFocus
      />
    </Form>
  );
}
