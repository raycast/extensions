const youtubeHosts = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"];

// Songlink resolves the matching platforms when someone opens the generated URL.
export function createMusicLink(text: string): string | undefined {
  if (text.length > 8192) return;

  const spotifyUri = text.trim().match(/^spotify:(track|album):([a-zA-Z0-9]{22})$/);
  const candidate = spotifyUri
    ? `https://open.spotify.com/${spotifyUri[1]}/${spotifyUri[2]}`
    : text.match(/https?:\/\/[^\s<>"“”]+/i)?.[0].replace(/[.,;!?)\]}]+$/, "");

  if (!candidate) return;
  const url = URL.parse(candidate);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port) return;

  const host = url.hostname;
  if (host === "song.link" || host === "album.link") {
    if (/^\/[a-zA-Z0-9_/-]+$/.test(url.pathname)) return `https://${host}${url.pathname}`;
    return;
  }

  if (host === "open.spotify.com") {
    const match = url.pathname.match(/^\/(?:intl-[a-z]{2}\/)?(track|album)\/([a-zA-Z0-9]{22})\/?$/);
    if (match) return `https://${match[1] === "album" ? "album.link" : "song.link"}/s/${match[2]}`;
    return;
  }

  if (host === "music.apple.com" || host === "geo.music.apple.com") {
    const match = url.pathname.match(/^\/[a-z]{2}\/(album|song)\/(?:[^/]+\/)?(\d+)\/?$/);
    if (!match) return;

    const songId = url.searchParams.get("i");
    if (songId !== null && !/^\d+$/.test(songId)) return;
    const domain = match[1] === "song" || songId ? "song.link" : "album.link";
    return `https://${domain}/i/${songId ?? match[2]}`;
  }

  if (youtubeHosts.includes(host)) {
    const videoId =
      host === "youtu.be"
        ? url.pathname.match(/^\/([\w-]{11})\/?$/)?.[1]
        : url.pathname === "/watch"
          ? url.searchParams.get("v")
          : url.pathname.match(/^\/(?:shorts|embed)\/([\w-]{11})\/?$/)?.[1];
    if (videoId && /^[\w-]{11}$/.test(videoId)) return `https://song.link/y/${videoId}`;
  }
}
