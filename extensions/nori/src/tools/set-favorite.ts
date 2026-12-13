import { request } from "../nori";
type Input = {
  /** Song ID from Find Music or Read Player. */
  id: string;
  on: boolean;
};
export default async function setFavorite({ id, on }: Input) {
  return request("favorite", { id, on });
}
