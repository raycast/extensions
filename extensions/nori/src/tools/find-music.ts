import { request } from "../nori";
type Input = {
  /** Search terms from the user, such as a track title or artist name. */
  query: string;
};
export default async function findMusic({ query }: Input) {
  return request("search", { query });
}
