import { request } from "../nori";
type Input = {
  /** Song ID from Find Music or Read Player. */
  id: string;
  /** Copy the exact title of the item with this ID from Find Music or Read Player. */
  title: string;
  /** True adds the song to favorites. False removes it. */
  on: boolean;
};
export const confirmation = ({ title, on }: Input) => ({
  message: on
    ? `Add “${title}” to favorites?`
    : `Remove “${title}” from favorites?`,
});
export default async function setFavorite({ id, on }: Input) {
  return request("favorite", { id, on });
}
