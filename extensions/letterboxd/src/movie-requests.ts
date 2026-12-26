import { getFullURL } from "./movie-data";

// Share work only until settlement. The persistent cache owns completed results.
export function shareMovieRequests<T>(
  load: (url: string, path: string) => Promise<T>,
) {
  const pending = new Map<string, Promise<T>>();
  return (urlPath: string) => {
    const url = getFullURL(urlPath);
    const path = new URL(url).pathname;
    const existing = pending.get(path);
    if (existing) return existing;

    const request = load(url, path).finally(() => pending.delete(path));
    pending.set(path, request);
    return request;
  };
}
