import { request } from "../nori";
type Input = { query: string };
export default async function findMusic({ query }: Input) {
  return request("search", { query });
}
