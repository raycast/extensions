import { Link, LinkingError } from "../link";

export class NetEaseLinkNeeded extends LinkingError {
  constructor() {
    super("Open song details or paste a NetEase share link in Copy Link as…");
  }
}

export function netEaseUrl(input: string): string | undefined {
  if (/\s/.test(input) || !URL.canParse(input)) return;
  const url = new URL(input);
  if (url.username || url.password || url.port) return;
  if (url.protocol === "orpheus:" && url.hostname === "song") {
    const id = url.pathname.match(/^\/([1-9]\d*)\/?$/)?.[1];
    if (id && !url.search && !url.hash) return "https://music.163.com/song?id=" + id;
    return;
  }
  if (!["http:", "https:"].includes(url.protocol) || !["music.163.com", "y.music.163.com"].includes(url.hostname))
    return;
  const route = url.hash.startsWith("#/") ? new URL("https://music.163.com" + url.hash.slice(1)) : url;
  const kind = route.pathname.match(/^\/(?:m\/)?(song|album|playlist|artist|djradio|program)\/?$/)?.[1];
  const ids = route.searchParams.getAll("id");
  if (!kind || ids.length !== 1 || !/^[1-9]\d*$/.test(ids[0])) return;
  return "https://music.163.com/" + kind + "?id=" + ids[0];
}

export function netEaseShare(text: string): Link | undefined {
  const input = text.trim();
  if (!input || input.length > 4096) return;
  // Accept one explicit share, not an arbitrary link in lyrics or a list of recommendations.
  const share = input.match(
    /^分享[^《\r\n]{0,300}(?:单曲|歌曲|专辑|歌单|节目)《([^》\r\n]+)》\s*[:：]?\s*(https?:\/\/\S+)(?:\s+[(（]来自@?网易云音乐[)）])?$/u,
  );
  const url = netEaseUrl(share?.[2] || input);
  if (!url) return;
  const app = "NetEase Music";
  return { kind: "item", app, url, title: share?.[1].trim() || app };
}
