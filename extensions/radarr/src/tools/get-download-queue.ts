import { radarrRequest, resolveInstance } from "@/lib/api/radarr-client";
import type { QueueItem } from "@/lib/types/queue";
import { formatFileSize } from "@/lib/utils/formatting";

type Input = {
  /** Name of the Radarr instance to use. Omit to use the active instance from the extension preferences. */
  instance?: string;
};

/**
 * Returns the current Radarr download queue with progress, remaining time and any warnings or errors.
 */
export default async function tool(input: Input) {
  const instance = resolveInstance(input.instance);
  const queue = await radarrRequest<{ totalRecords: number; records: QueueItem[] }>(instance, "/queue", {
    params: { includeMovie: true, pageSize: 100 },
  });

  return {
    instance: instance.name,
    totalItems: queue.totalRecords,
    returned: queue.records.length,
    items: queue.records.map(item => ({
      id: item.id,
      movie: item.movie ? `${item.movie.title} (${item.movie.year})` : undefined,
      release: item.title,
      status: item.status,
      state: item.trackedDownloadState,
      health: item.trackedDownloadStatus,
      progressPercent: item.size > 0 ? Math.round(((item.size - item.sizeleft) / item.size) * 100) : 0,
      size: formatFileSize(item.size),
      remaining: formatFileSize(item.sizeleft),
      timeLeft: item.timeleft,
      estimatedCompletionTime: item.estimatedCompletionTime,
      protocol: item.protocol,
      downloadClient: item.downloadClient,
      indexer: item.indexer,
      messages: item.statusMessages?.flatMap(message => message.messages).filter(Boolean),
    })),
  };
}
