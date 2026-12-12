const UTM = {
  utm_source: 'raycast',
  utm_medium: 'extension',
  utm_campaign: 'netlify-raycast-extension',
};

const isNetlifyPage = (hostname: string) =>
  (hostname === 'netlify.com' || hostname.endsWith('.netlify.com')) &&
  hostname !== 'api.netlify.com';

export function withUtm(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (!isNetlifyPage(parsed.hostname)) return url;
  for (const [key, value] of Object.entries(UTM)) {
    parsed.searchParams.set(key, value);
  }
  return parsed.toString();
}

export function withUtmLinks(markdown: string): string {
  return markdown.replace(
    /\]\((https:\/\/[^)\s]+)\)/g,
    (_, url: string) => `](${withUtm(url)})`,
  );
}
