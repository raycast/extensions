export function selectEndpoint<T extends { key: string }>(endpoints: T[], savedKey?: string): T | undefined {
  return savedKey === undefined ? endpoints[0] : endpoints.find((endpoint) => endpoint.key === savedKey);
}

export function formatUptime(uptime?: number) {
  if (uptime === undefined) return "—";
  const percent = Number((uptime * 100).toFixed(2));
  if (percent === 100 && uptime < 1) return ">99.99%";
  if (percent === 0 && uptime > 0) return "<0.01%";
  return `${percent}%`;
}
