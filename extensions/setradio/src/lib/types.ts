/** Shapes of `setradio <cmd> --json` results. Mirrors `trackDict` and `Control.run` in Control.swift. */

export interface Track {
  id: string;
  url: string;
  title?: string;
  channel?: string;
  duration_s?: number;
}

export interface CurrentTrack extends Track {
  position_s: number;
  loved: boolean;
  /** Present when the set has a tracklist. */
  song?: { name: string; start_s: number };
}

export interface QueueItem extends Track {
  index: number;
}

export interface HistoryItem extends Track {
  finished: boolean;
  loved: boolean;
  banned: boolean;
}

export interface Status {
  playing: boolean;
  waiting_for_download: boolean;
  cached_hours: number;
  queue_count: number;
  activity: string;
  recommendations: string;
  data_dir: string;
  current?: CurrentTrack;
}

export interface Why extends Track {
  quality: number;
  min_quality: number;
  rules: string[];
  verdict: string;
  state: string;
}

export interface Song {
  name: string;
  saved: boolean;
  plays: number;
  set_id: string;
  set_title: string;
  position_s: number;
  listen: string;
  beatport?: string;
  bandcamp?: string;
  apple_music?: string;
}

export interface SaveResult {
  song?: string;
  position_s: number;
  set: Track;
}

export interface LoveResult {
  loved: Track;
  note: string;
}

export interface BanResult {
  banned: Track;
}

export interface NextResult {
  message: string;
  set: Track;
}

/** Video seed returns `seed` + `queued_next`; playlist seed returns only `message`. */
export interface SeedResult {
  seed?: string;
  queued_next?: Track[];
  message?: string;
}

export interface RemoveResult {
  removed: string;
}

/** Command name -> result type. Commands that return a status object share `Status`. */
export interface Results {
  status: Status;
  queue: QueueItem[];
  history: HistoryItem[];
  why: Why;
  search: Track[];
  play: Status;
  pause: Status;
  toggle: Status;
  skip: Status;
  jump: Status;
  seek: Status;
  refill: Status;
  love: LoveResult;
  save: SaveResult;
  songs: Song[];
  ban: BanResult;
  next: NextResult;
  playnow: NextResult;
  seed: SeedResult;
  remove: RemoveResult;
  move: Track[];
  log: string[];
}

export type Command = keyof Results;
