import { api } from "../lib/api";
import { parseQuery } from "../lib/query";
import { reservedRange, rowsText, subnetRows } from "../lib/rows";

type Input = {
  /** An IP address, a domain, an ASN such as AS15169, or a CIDR range such as 10.0.0.0/22 */
  query: string;
};

export default async function tool({ query }: Input) {
  const q = parseQuery(query);
  if (!q) throw new Error("That isn't an IP address, domain, ASN or CIDR range.");
  switch (q.kind) {
    case "ip": {
      const reserved = reservedRange(q.value);
      return reserved ? `${q.value} isn't a public address: ${reserved}` : api.ip(q.value);
    }
    case "cidr":
      return rowsText(subnetRows(q.value));
    case "asn":
      return api.asn(q.value);
    case "domain":
      return api.domain(q.value);
  }
}
