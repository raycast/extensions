import { request } from "../nori";
type Input = {
  /** Song ID from Find Music or Read Player. */
  id: string;
  /** Playlist ID from Read Player playlists. */
  playlist: string;
};
export const confirmation = async ({ playlist }: Input) => {
  const list = (await request("playlists")).find((p) => p.id === playlist);
  if (!list) throw new Error("Playlist no longer available.");
  return { message: "Add this song to “" + list.title + "”?" };
};
export default async function addSong({ id, playlist }: Input) {
  return request("add", { id, playlist });
}
