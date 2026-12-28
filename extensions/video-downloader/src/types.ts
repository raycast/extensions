export type Format = {
  format_id: string;
  vcodec?: string | null;
  acodec?: string | null;
  ext: string;
  video_ext: string;
  protocol: string;
  filesize?: number;
  filesize_approx?: number;
  resolution: string;
  tbr: number | null;
  fps?: number | null;
  dynamic_range?: string | null;
  language?: string | null;
  format_note?: string;
  // Where yt-dlp would download this format from.
  url?: string;
};

export type Video = {
  id: string;
  title: string;
  duration: number;
  live_status: string | null;
  formats: Format[];
  // Per language code, the files a site offers; only their presence and name are read.
  subtitles?: Record<string, { ext?: string; name?: string }[]>;
  automatic_captions?: Record<string, { ext?: string; name?: string }[]>;
};
