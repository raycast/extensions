import { usePromise } from "@raycast/utils";
import type { Page } from "./drive";
import { reportFailure } from "./session";

export function useFolderPages(
  folder: string,
  read: (id: string, offset: number) => Promise<Page>,
  restore?: (trail: NonNullable<Page["trail"]>) => void,
) {
  const result = usePromise(
    (id: string) =>
      async ({ cursor = 0 }: { page: number; cursor?: number }) => {
        const page = await read(id, cursor);
        return { data: [page], hasMore: page.next !== undefined, cursor: page.next };
      },
    [folder],
    {
      onData: ([first], page) => {
        if (page?.page === 0 && first.trail) restore?.(first.trail);
      },
      onError: reportFailure,
    },
  );
  const entries = result.data?.flatMap((page) => page.items) ?? [];
  const items = Array.from(new Map(entries.map((item) => [(item.folder ? "d:" : "f:") + item.id, item])).values());
  return { ...result, items };
}
