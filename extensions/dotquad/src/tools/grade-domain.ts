import { api } from "../lib/api";
import { parseQuery } from "../lib/query";

type Input = {
  /** The domain to grade, such as example.com */
  domain: string;
};

export default async function tool({ domain }: Input) {
  const q = parseQuery(domain);
  if (q?.kind !== "domain") throw new Error("That isn't a domain. Use one such as example.com.");
  return api.check(q.value);
}
