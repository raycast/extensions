import { read } from "../lib/tools";

type Input = {
  /** A street address with a town or postal code, such as "1 Apple Park Way, Cupertino". */
  address: string;
};

/**
 * Check an address with Apple's geocoder before using it for a location alarm. Writes nothing.
 * status is resolved, ambiguous, imprecise, or unconfirmed; only use a resolved match.
 */
export default async function tool(input: Input) {
  return read(["location-lookup", "--json", "--", input.address]);
}
