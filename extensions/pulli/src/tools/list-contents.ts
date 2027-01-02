import { projectCollectionItem, projectPackFile, unreadableRowsNotice } from "../lib/fetch-projection";
import { listContents } from "../lib/pulli-client";
import { withToolGuard } from "../lib/tool-guard";

type Input = {
	/**
	 * Id of a fetch from a previous list-fetches result. Only a torrent pack or a
	 * collection has contents; a single fetch does not.
	 */
	fetchId: string;
};

/**
 * List what a fetch holds. A torrent pack returns `files`; a collection returns `items`.
 * Each file has index, path, size and state. state: skipped = not selected,
 * pending = selected but not yet fetched, fetched = done.
 * Each item has ordinal, name and status, in ordinal order.
 * Files and items have no ids of their own and no tool of their own: act on them through
 * their fetch, pausing or resuming the fetch by the id from list-fetches.
 */
export default async function tool(input: Input) {
	return withToolGuard(async () => {
		const contents = await listContents(input.fetchId);
		const notice = contents.unreadable > 0 ? unreadableRowsNotice(contents.unreadable) : null;
		if (contents.kind === "torrent_pack") {
			return { files: contents.files.map(projectPackFile), unreadableRows: contents.unreadable, notice };
		}
		return { items: contents.items.map(projectCollectionItem), unreadableRows: contents.unreadable, notice };
	});
}
