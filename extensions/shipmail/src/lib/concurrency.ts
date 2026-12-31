const MAILBOX_CONCURRENCY = 4;

export async function mapLimit<T, R>(items: readonly T[], limit: number, map: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  const queue = items.map((item, index) => ({ item, index }));
  const worker = async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      try {
        results[entry.index] = await map(entry.item);
      } catch (error) {
        queue.length = 0;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export function forEachMailbox<T, R>(mailboxes: readonly T[], map: (mailbox: T) => Promise<R>): Promise<R[]> {
  return mapLimit(mailboxes, MAILBOX_CONCURRENCY, map);
}
