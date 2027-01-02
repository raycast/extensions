import { readLocalNetwork } from "../lib/local-network";

export default async function tool() {
  return (await readLocalNetwork()) ?? "This computer isn't on a network.";
}
