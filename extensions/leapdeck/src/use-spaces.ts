import { useEffect, useState } from "react";
import { Listing, watchSpaces } from "./spaces";

/** The Spaces, kept current while the command is open. Undefined until the first answer, null while there is none. */
export function useSpaces(): Listing | null | undefined {
  const [listing, setListing] = useState<Listing | null>();
  useEffect(() => watchSpaces(setListing), []);
  return listing;
}
