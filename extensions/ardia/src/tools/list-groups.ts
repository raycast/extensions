import { ardia } from "../lib";

/** List Ardia tab groups with id, name, profile, pinned state and tab ids. */
export default async function tool() {
  return JSON.parse(await ardia(["groups", "--json"]));
}
