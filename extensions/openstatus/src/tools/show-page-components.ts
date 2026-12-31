import { listPageComponents } from "../api/client";

type Input = {
  /** The ID of the Status Page. Fetch from show-status-pages */
  pageId: string;
};

export default async function ({ pageId }: Input) {
  return listPageComponents(pageId);
}
