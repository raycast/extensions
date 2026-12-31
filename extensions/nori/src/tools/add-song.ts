import { request } from "../nori";
type Input = {
  /** Song ID from Find Music or Read Player. */
  id: string;
  /** Copy the exact title of the item with this ID from Find Music or Read Player. */
  title: string;
  /** Playlist ID from Read Player playlists. */
  playlist: string;
};
export const confirmation = async ({ title, playlist }: Input) => {
  const list = (await request("playlists")).find((p) => p.id === playlist);
  if (!list) throw new Error("Playlist no longer available.");
  return { message: `Add “${title}” to “${list.title}”?` };
};
export default async function addSong({ id, playlist }: Input) {
  return request("add", { id, playlist });
}
