import { type ActiveTimer, ApiError, type Client, type Project, type TrackTimerApi } from "./api";
import { recentEntries } from "./model";
import type { QueryCache } from "./query-cache";

type History = Awaited<ReturnType<TrackTimerApi["getEntries"]>>;
const RECENT_TIMERS = "recent-timers";
// Refresh both together since the running timer changes which five choices are eligible.
const TIMER_TTL = 15_000;

export function cachedApi(api: TrackTimerApi, cache: QueryCache) {
  const cachedTimer = () => {
    const saved = cache.read<ActiveTimer | null>("timer");
    if (!saved) return undefined;
    return saved.data
      ? {
          ...saved.data,
          elapsedSeconds:
            saved.data.elapsedSeconds +
            Math.max(0, Math.floor((Date.now() - saved.updatedAt) / 1000)),
        }
      : null;
  };
  async function read<T>(key: string, ttl: number, loader: () => Promise<T>, force: boolean) {
    try {
      return await cache.fetch(key, ttl, loader, force);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403))
        cache.invalidateAll();
      throw error;
    }
  }
  const getProjects = (clientId: string, force = false) =>
    read(`projects:${clientId}`, 300_000, () => api.getProjects(clientId), force);

  async function trackablePage(cursor?: string, force = false): Promise<History> {
    const page = await api.getEntries(cursor);
    const candidates = recentEntries(page.entries);
    // History includes archived and unassigned work. The project picker only lists
    // assigned projects on active clients. Share its cache across both commands.
    const clients = [...new Set(candidates.map((entry) => entry.clientId))];
    const projects = new Set<string>();
    for (let i = 0; i < clients.length; i += 5) {
      const lists = await Promise.all(clients.slice(i, i + 5).map((id) => getProjects(id, force)));
      for (const project of lists.flat()) projects.add(project.id);
    }
    return {
      entries: candidates.filter((entry) => projects.has(entry.projectId)),
      nextCursor: page.nextCursor,
    };
  }
  return {
    cached: {
      timer: cachedTimer,
      entries: () => cache.read<History>(RECENT_TIMERS)?.data,
      clients: () => cache.read<Client[]>("clients")?.data,
      projects: (clientId: string) => cache.read<Project[]>(`projects:${clientId}`)?.data,
    },
    api: {
      async getTimer(force = false) {
        const result = await read("timer", TIMER_TTL, () => api.getTimer(), force);
        const confirmed = cachedTimer();
        return confirmed === undefined ? result : confirmed;
      },
      getEntries: (cursor?: string, force = false) =>
        cursor
          ? trackablePage(cursor, force)
          : read(RECENT_TIMERS, TIMER_TTL, () => trackablePage(undefined, force), force),
      getClients: (force = false) => read("clients", 300_000, () => api.getClients(), force),
      getProjects,
    },
    confirmTimer(timer: ActiveTimer | null) {
      cache.write("timer", timer);
      cache.invalidate(RECENT_TIMERS);
    },
    invalidateTimers() {
      cache.invalidate("timer");
      cache.invalidate(RECENT_TIMERS);
    },
  };
}
