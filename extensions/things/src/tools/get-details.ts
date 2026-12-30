import { getItemDetails } from '../api';

type Input = {
  /** IDs of the to-dos and/or projects to read. Get IDs from get-todos or get-overview. Pass all IDs in one call. */
  ids: string[];
};

export default async function ({ ids }: Input) {
  return await getItemDetails(ids);
}
