import tls from "node:tls";
import { parseProtoFields, pbStringField, pbVarintField } from "../remote-v2/proto-wire";

const NS_CONNECTION = "urn:x-cast:com.google.cast.tp.connection";
const NS_HEARTBEAT = "urn:x-cast:com.google.cast.tp.heartbeat";
const NS_RECEIVER = "urn:x-cast:com.google.cast.receiver";
const NS_MEDIA = "urn:x-cast:com.google.cast.media";

const CAST_ERROR_MESSAGE_TYPES = new Set([
  "INVALID_REQUEST",
  "LAUNCH_ERROR",
  "LOAD_FAILED",
  "LOAD_CANCELLED",
  "INVALID_PLAYER_STATE",
]);

export const CAST_APP_IDS = {
  BACKDROP_AMBIENT: "E8C28D3C", // Wakes Google TV & triggers HDMI-CEC without opening a paid app
  DEFAULT_MEDIA_RECEIVER: "CC1AD845",
  YOUTUBE: "233637DE",
  NETFLIX: "CA5E8412",
  PRIME_VIDEO: "10AAD887",
  DISNEY_PLUS: "C3DE6BC2",
  SPOTIFY: "CC32E753",
  PLEX: "9AC194DC",
} as const;

export interface CastMediaTrack {
  trackId: number;
  type: "TEXT" | "AUDIO" | "VIDEO";
  name?: string;
  language?: string;
  subtype?: string;
}

export interface CastNowPlayingStatus {
  isStandBy: boolean;
  isActiveInput: boolean;
  volumeLevel: number; // 0.0 to 1.0
  volumeMuted: boolean;
  appId?: string;
  appDisplayName?: string;
  transportId?: string;
  sessionId?: string;
  mediaSessionId?: number;
  playerState?: "IDLE" | "PLAYING" | "PAUSED" | "BUFFERING";
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  currentTime?: number;
  duration?: number;
  tracks?: CastMediaTrack[];
  activeTrackIds?: number[];
}

interface CastWireMessage {
  sourceId: string;
  destinationId: string;
  namespace: string;
  payloadUtf8: string;
}

function encodeCastMessage(msg: CastWireMessage): Buffer {
  const body = Buffer.concat([
    pbVarintField(1, 0), // protocol_version = CASTV2_1_0 (0)
    pbStringField(2, msg.sourceId),
    pbStringField(3, msg.destinationId),
    pbStringField(4, msg.namespace),
    pbVarintField(5, 0), // payload_type = STRING (0)
    pbStringField(6, msg.payloadUtf8),
  ]);
  const header = Buffer.alloc(4);
  header.writeUInt32BE(body.length, 0);
  return Buffer.concat([header, body]);
}

function decodeCastMessage(body: Buffer): CastWireMessage {
  let sourceId = "";
  let destinationId = "";
  let namespace = "";
  let payloadUtf8 = "";

  for (const f of parseProtoFields(body)) {
    if (f.fieldNumber === 2 && f.bytes) sourceId = f.bytes.toString("utf8");
    if (f.fieldNumber === 3 && f.bytes) destinationId = f.bytes.toString("utf8");
    if (f.fieldNumber === 4 && f.bytes) namespace = f.bytes.toString("utf8");
    if (f.fieldNumber === 6 && f.bytes) payloadUtf8 = f.bytes.toString("utf8");
  }
  return { sourceId, destinationId, namespace, payloadUtf8 };
}

class UInt32FrameDecoder {
  private buf = Buffer.alloc(0);

  push(chunk: Buffer): Buffer[] {
    this.buf = Buffer.concat([this.buf, chunk]);
    const frames: Buffer[] = [];
    while (this.buf.length >= 4) {
      const len = this.buf.readUInt32BE(0);
      if (len > 2_097_152) {
        throw new Error(`Invalid CastV2 frame size: ${len}`);
      }
      if (this.buf.length < 4 + len) break;
      frames.push(this.buf.subarray(4, 4 + len));
      this.buf = this.buf.subarray(4 + len);
    }
    return frames;
  }
}

/**
 * Lightweight zero-dependency Google CastV2 client (TCP/TLS port 8009).
 * Provides zero-PIN Now Playing telemetry, exact 0–100% volume/mute control,
 * Cast Receiver app launching, direct media loading, and HDMI-CEC TV wake.
 */
export class CastV2Client {
  private socket: tls.TLSSocket | null = null;
  private decoder = new UInt32FrameDecoder();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private reqSeq = 1;
  private pending = new Map<number, (json: Record<string, unknown>) => void>();
  private connectedDestinations = new Set<string>();
  private readonly senderId = `sender-raycast-${Math.floor(Math.random() * 10000)}`;

  constructor(
    private readonly host: string,
    private readonly port: number = 8009
  ) {}

  async connect(timeoutMs = 1500): Promise<void> {
    if (this.socket && !this.socket.destroyed) return;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.disconnect();
          reject(new Error(`CastV2 connection timed out (${this.host}:${this.port})`));
        }
      }, timeoutMs);

      const sock = tls.connect({
        host: this.host,
        port: this.port,
        minVersion: "TLSv1.2",
        rejectUnauthorized: false,
      });
      sock.setNoDelay(true);
      this.socket = sock;

      sock.once("secureConnect", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.ensureVirtualConnect("receiver-0");
        this.sendJson("receiver-0", NS_HEARTBEAT, { type: "PING" });
        this.heartbeatTimer = setInterval(() => {
          this.sendJson("receiver-0", NS_HEARTBEAT, { type: "PING" });
        }, 5000);
        this.heartbeatTimer.unref?.();
        resolve();
      });

      sock.on("data", (chunk: Buffer) => {
        try {
          for (const frame of this.decoder.push(chunk)) {
            const msg = decodeCastMessage(frame);
            this.handleMessage(msg);
          }
        } catch {
          // Ignore malformed Cast frames
        }
      });

      sock.on("error", (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });

      sock.on("close", () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error("CastV2 socket closed during connect"));
        }
      });
    });
  }

  private handleMessage(msg: CastWireMessage): void {
    if (!msg.payloadUtf8) return;
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(msg.payloadUtf8) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.namespace === NS_HEARTBEAT && json.type === "PING") {
      this.sendJson(msg.sourceId || "receiver-0", NS_HEARTBEAT, { type: "PONG" });
      return;
    }

    const reqId = typeof json.requestId === "number" ? json.requestId : undefined;
    if (reqId !== undefined && this.pending.has(reqId)) {
      const cb = this.pending.get(reqId)!;
      this.pending.delete(reqId);
      cb(json);
    }
  }

  private ensureVirtualConnect(destinationId: string): void {
    if (this.connectedDestinations.has(destinationId)) return;
    this.connectedDestinations.add(destinationId);
    this.sendJson(destinationId, NS_CONNECTION, {
      type: "CONNECT",
      origin: {},
      userAgent: "RaycastAndroidTV/1.0",
    });
  }

  private sendJson(destinationId: string, namespace: string, payload: Record<string, unknown>): void {
    if (!this.socket || this.socket.destroyed) return;
    const wire = encodeCastMessage({
      sourceId: this.senderId,
      destinationId,
      namespace,
      payloadUtf8: JSON.stringify(payload),
    });
    this.socket.write(wire);
  }

  private request(
    destinationId: string,
    namespace: string,
    payload: Record<string, unknown>,
    timeoutMs = 1500
  ): Promise<Record<string, unknown>> {
    this.ensureVirtualConnect(destinationId);
    const requestId = this.reqSeq++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`CastV2 request ${String(payload.type)} timed out`));
      }, timeoutMs);

      this.pending.set(requestId, (res) => {
        clearTimeout(timer);
        const replyType = typeof res.type === "string" ? res.type : "";
        if (CAST_ERROR_MESSAGE_TYPES.has(replyType)) {
          const reason = typeof res.reason === "string" ? ` (${res.reason})` : "";
          reject(new Error(`CastV2 ${String(payload.type)} rejected: ${replyType}${reason}`));
          return;
        }
        resolve(res);
      });

      this.sendJson(destinationId, namespace, { ...payload, requestId });
    });
  }

  async getStatus(timeoutMs = 1500): Promise<CastNowPlayingStatus> {
    await this.connect(timeoutMs);
    const recRes = await this.request("receiver-0", NS_RECEIVER, { type: "GET_STATUS" }, timeoutMs);
    const statusObj = (recRes.status ?? {}) as Record<string, unknown>;
    const volumeObj = (statusObj.volume ?? {}) as Record<string, unknown>;
    const apps = Array.isArray(statusObj.applications)
      ? (statusObj.applications as Array<Record<string, unknown>>)
      : [];
    const primaryApp = apps.find((a) => !a.isIdleScreen) ?? apps[0];

    const out: CastNowPlayingStatus = {
      isStandBy: Boolean(statusObj.isStandBy),
      isActiveInput: statusObj.isActiveInput !== false,
      volumeLevel: typeof volumeObj.level === "number" ? volumeObj.level : 0,
      volumeMuted: Boolean(volumeObj.muted),
      appId: typeof primaryApp?.appId === "string" ? primaryApp.appId : undefined,
      appDisplayName: typeof primaryApp?.displayName === "string" ? primaryApp.displayName : undefined,
      transportId: typeof primaryApp?.transportId === "string" ? primaryApp.transportId : undefined,
      sessionId: typeof primaryApp?.sessionId === "string" ? primaryApp.sessionId : undefined,
    };

    // Query active media session if the foreground app exposes urn:x-cast:com.google.cast.media
    const namespaces = Array.isArray(primaryApp?.namespaces)
      ? (primaryApp.namespaces as Array<{ name?: string }>).map((n) => n.name)
      : [];
    if (out.transportId && namespaces.includes(NS_MEDIA)) {
      try {
        const mediaRes = await this.request(out.transportId, NS_MEDIA, { type: "GET_STATUS" }, 900);
        const mediaArr = Array.isArray(mediaRes.status) ? (mediaRes.status as Array<Record<string, unknown>>) : [];
        const m = mediaArr[0];
        if (m) {
          out.mediaSessionId = typeof m.mediaSessionId === "number" ? m.mediaSessionId : undefined;
          const ps = String(m.playerState ?? "");
          if (ps === "PLAYING" || ps === "PAUSED" || ps === "BUFFERING" || ps === "IDLE") {
            out.playerState = ps;
          }
          if (typeof m.currentTime === "number") out.currentTime = m.currentTime;

          const mediaInfo = (m.media ?? {}) as Record<string, unknown>;
          if (typeof mediaInfo.duration === "number") out.duration = mediaInfo.duration;

          if (Array.isArray(m.activeTrackIds)) {
            out.activeTrackIds = m.activeTrackIds.filter((id): id is number => typeof id === "number");
          }

          if (Array.isArray(mediaInfo.tracks)) {
            out.tracks = (mediaInfo.tracks as Array<Record<string, unknown>>)
              .filter(
                (t) => typeof t.trackId === "number" && (t.type === "TEXT" || t.type === "AUDIO" || t.type === "VIDEO")
              )
              .map((t) => ({
                trackId: t.trackId as number,
                type: t.type as "TEXT" | "AUDIO" | "VIDEO",
                name: typeof t.name === "string" ? t.name : undefined,
                language: typeof t.language === "string" ? t.language : undefined,
                subtype: typeof t.subtype === "string" ? t.subtype : undefined,
              }));
          }

          const meta = (mediaInfo.metadata ?? {}) as Record<string, unknown>;
          if (typeof meta.title === "string") out.title = meta.title;
          if (typeof meta.subtitle === "string") out.subtitle = meta.subtitle;
          else if (typeof meta.artist === "string") out.subtitle = meta.artist;
          else if (typeof meta.seriesTitle === "string") out.subtitle = meta.seriesTitle;

          const images = Array.isArray(meta.images) ? (meta.images as Array<{ url?: string }>) : [];
          if (typeof images[0]?.url === "string") out.imageUrl = images[0].url;
        }
      } catch {
        // Non-Cast native apps may ignore MEDIA GET_STATUS; receiver status still valid
      }
    }

    return out;
  }

  async launchApp(appId: string, timeoutMs = 4000): Promise<CastNowPlayingStatus> {
    await this.connect(1500);
    await this.request("receiver-0", NS_RECEIVER, { type: "LAUNCH", appId }, timeoutMs);
    const status = await this.getStatus(1500);
    if (status.appId !== appId && appId !== CAST_APP_IDS.BACKDROP_AMBIENT) {
      throw new Error(`CastV2 receiver did not start app ${appId} (active: ${status.appId ?? "none"})`);
    }
    return status;
  }

  /**
   * Streams a direct HTTP(S) MP4 / HLS (.m3u8) / WebM / MP3 URL via Chromecast Default Media Receiver (`CC1AD845`).
   */
  async loadDirectMediaUrl(
    mediaUrl: string,
    opts?: { title?: string; startSeconds?: number; contentType?: string }
  ): Promise<void> {
    const status = await this.launchApp(CAST_APP_IDS.DEFAULT_MEDIA_RECEIVER, 5000);
    if (!status.transportId) {
      throw new Error("Chromecast Default Media Receiver did not expose a media transport.");
    }
    const lower = mediaUrl.toLowerCase();
    const contentType =
      opts?.contentType ??
      (lower.includes(".m3u8")
        ? "application/x-mpegurl"
        : lower.includes(".webm")
          ? "video/webm"
          : lower.includes(".mp3")
            ? "audio/mpeg"
            : "video/mp4");

    await this.request(
      status.transportId,
      NS_MEDIA,
      {
        type: "LOAD",
        autoplay: true,
        currentTime: opts?.startSeconds ?? 0,
        media: {
          contentId: mediaUrl,
          contentType,
          streamType: "BUFFERED",
          metadata: {
            metadataType: 0,
            title: opts?.title || "Browser Stream",
          },
        },
      },
      4000
    );
  }

  async setVolume(level0To1: number): Promise<void> {
    const clamped = Math.max(0, Math.min(1, level0To1));
    await this.connect(1500);
    await this.request("receiver-0", NS_RECEIVER, {
      type: "SET_VOLUME",
      volume: { level: Number(clamped.toFixed(2)) },
    });
  }

  async setMuted(muted: boolean): Promise<void> {
    await this.connect(1500);
    await this.request("receiver-0", NS_RECEIVER, {
      type: "SET_VOLUME",
      volume: { muted },
    });
  }

  async controlMedia(command: "PLAY" | "PAUSE" | "STOP" | "SEEK", seekSeconds?: number): Promise<boolean> {
    const status = await this.getStatus(1200);
    if (!status.transportId || status.mediaSessionId === undefined) {
      return false;
    }
    const payload: Record<string, unknown> = {
      type: command,
      mediaSessionId: status.mediaSessionId,
    };
    if (command === "SEEK" && typeof seekSeconds === "number") {
      payload.currentTime = Math.max(0, seekSeconds);
    }
    await this.request(status.transportId, NS_MEDIA, payload, 1200);
    return true;
  }

  async toggleCaptions(timeoutMs = 1200): Promise<{ handled: boolean; enabled?: boolean; trackLabel?: string }> {
    const status = await this.getStatus(timeoutMs);
    if (!status.transportId || status.mediaSessionId === undefined || !status.tracks?.length) {
      return { handled: false };
    }
    const textTracks = status.tracks.filter((t) => t.type === "TEXT");
    if (textTracks.length === 0) {
      return { handled: false };
    }

    const activeIds = status.activeTrackIds ?? [];
    const textTrackIds = new Set(textTracks.map((t) => t.trackId));
    const hasActiveText = activeIds.some((id) => textTrackIds.has(id));

    if (hasActiveText) {
      const nextIds = activeIds.filter((id) => !textTrackIds.has(id));
      await this.request(
        status.transportId,
        NS_MEDIA,
        { type: "EDIT_TRACKS_INFO", mediaSessionId: status.mediaSessionId, activeTrackIds: nextIds },
        1200
      );
      return { handled: true, enabled: false };
    }

    const preferred = textTracks.find((t) => t.language?.toLowerCase().startsWith("en")) ?? textTracks[0];
    const nextIds = [...activeIds.filter((id) => !textTrackIds.has(id)), preferred.trackId];
    await this.request(
      status.transportId,
      NS_MEDIA,
      { type: "EDIT_TRACKS_INFO", mediaSessionId: status.mediaSessionId, activeTrackIds: nextIds },
      1200
    );
    return { handled: true, enabled: true, trackLabel: preferred.name || preferred.language || "Subtitles" };
  }

  async cycleAudioTrack(timeoutMs = 1200): Promise<{ handled: boolean; trackLabel?: string }> {
    const status = await this.getStatus(timeoutMs);
    const audioTracks = status.tracks?.filter((t) => t.type === "AUDIO") ?? [];
    if (!status.transportId || status.mediaSessionId === undefined || audioTracks.length < 2) {
      return { handled: false };
    }

    const activeIds = status.activeTrackIds ?? [];
    const audioTrackIds = new Set(audioTracks.map((t) => t.trackId));
    const curIdx = audioTracks.findIndex((t) => activeIds.includes(t.trackId));
    const nextTrack = audioTracks[(curIdx + 1) % audioTracks.length];
    const nextIds = [...activeIds.filter((id) => !audioTrackIds.has(id)), nextTrack.trackId];

    await this.request(
      status.transportId,
      NS_MEDIA,
      { type: "EDIT_TRACKS_INFO", mediaSessionId: status.mediaSessionId, activeTrackIds: nextIds },
      1200
    );
    return { handled: true, trackLabel: nextTrack.name || nextTrack.language || "Next Audio" };
  }

  disconnect(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.pending.clear();
    this.connectedDestinations.clear();
    if (this.socket && !this.socket.destroyed) {
      this.socket.destroy();
    }
    this.socket = null;
  }
}
