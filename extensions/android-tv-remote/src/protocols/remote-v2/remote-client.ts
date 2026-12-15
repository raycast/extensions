import { EventEmitter } from "node:events";
import tls from "node:tls";
import { ClientCertificate, computeCertSha256Hex } from "./cert-gen";
import {
  ACTION_TO_KEYCODE,
  RemoteActionName,
  RemoteDirection,
  RemoteKeyCode,
  canSendLosslessKeycodes,
  charToKeyCode,
} from "./keycodes";
import {
  ATV_FEATURE_MASK,
  DecodedRemoteMessage,
  VarintFrameDecoder,
  decodeRemoteMessage,
  encodeRemoteAppLinkLaunch,
  encodeRemoteConfigure,
  encodeRemoteImeBatchEdit,
  encodeRemoteKeyInject,
  encodeRemotePingResponse,
  encodeRemoteSetActive,
} from "./proto-wire";

export class CertMismatchError extends Error {
  constructor(
    public readonly expectedSha256: string,
    public readonly actualSha256: string
  ) {
    super(
      `TV TLS certificate fingerprint mismatch (expected ${expectedSha256.slice(0, 12)}…, got ${actualSha256.slice(0, 12)}…)`
    );
    this.name = "CertMismatchError";
  }
}

export class PairingRevokedError extends Error {
  constructor(message = "TV rejected client certificate — please re-pair this TV in Raycast.") {
    super(message);
    this.name = "PairingRevokedError";
  }
}

export interface LiveTvRemoteState {
  connected: boolean;
  poweredOn: boolean;
  powerStateKnown: boolean;
  volumeLevel?: number;
  volumeMax?: number;
  volumeMuted?: boolean;
  currentAppPackage?: string;
  currentAppLabel?: string;
  imeActive: boolean;
  imeCounter: number;
  fieldCounter: number;
  fieldValue: string;
  fieldLabel?: string;
  tvModel?: string;
  tvVendor?: string;
  lastActivityAt: number;
}

export interface AtvRemoteConnectOptions {
  host: string;
  port?: number;
  clientCert: ClientCertificate;
  expectedServerCertSha256?: string;
  connectTimeoutMs?: number;
}

/**
 * Operational Android TV Remote Protocol v2 client over mTLS (TCP port 6466).
 * Handles TOFU SHA-256 certificate pinning, automatic RemoteConfigure / RemoteSetActive handshake,
 * immediate RemotePingRequest keepalive echoing, KeyInject (short & safe long-press), IME text sync,
 * and zero-ADB RemoteAppLinkLaunchRequest deep links.
 */
export class AtvRemoteClient extends EventEmitter {
  private socket: tls.TLSSocket | null = null;
  private decoder = new VarintFrameDecoder();
  private configured = false;
  private activeLongPressKey: RemoteKeyCode | null = null;

  public state: LiveTvRemoteState = {
    connected: false,
    poweredOn: true,
    powerStateKnown: false,
    imeActive: false,
    imeCounter: 0,
    fieldCounter: 0,
    fieldValue: "",
    lastActivityAt: 0,
  };

  constructor(private readonly opts: AtvRemoteConnectOptions) {
    super();
  }

  get isConnected(): boolean {
    return Boolean(this.socket && !this.socket.destroyed && this.state.connected);
  }

  async connect(): Promise<LiveTvRemoteState> {
    if (this.isConnected) return this.state;

    const port = this.opts.port ?? 6466;
    const timeoutMs = this.opts.connectTimeoutMs ?? 1500;

    return new Promise((resolve, reject) => {
      let settled = false;
      const finishOk = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.state.connected = true;
        this.state.lastActivityAt = Date.now();
        this.emit("state", { ...this.state });
        resolve({ ...this.state });
      };

      const finishErr = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.disconnect();
        reject(err);
      };

      const timer = setTimeout(() => {
        finishErr(new Error(`Timed out connecting to TV at ${this.opts.host}:${port}`));
      }, timeoutMs);

      const sock = tls.connect({
        host: this.opts.host,
        port,
        cert: this.opts.clientCert.certPem,
        key: this.opts.clientCert.keyPem,
        minVersion: "TLSv1.2",
        rejectUnauthorized: false, // Verified explicitly via pinned SHA-256 below
      });
      sock.setNoDelay(true);
      this.socket = sock;

      sock.once("secureConnect", () => {
        const peer = sock.getPeerCertificate(true);
        if (!peer || !peer.raw || peer.raw.length === 0) {
          finishErr(new PairingRevokedError("TV did not return a valid peer certificate."));
          return;
        }

        const actualSha256 = computeCertSha256Hex(Buffer.from(peer.raw));
        if (this.opts.expectedServerCertSha256 && actualSha256 !== this.opts.expectedServerCertSha256.toLowerCase()) {
          finishErr(new CertMismatchError(this.opts.expectedServerCertSha256, actualSha256));
          return;
        }

        // Proactively send RemoteConfigure if the TV hasn't spoken within 80ms
        setTimeout(() => {
          if (!this.configured && this.socket && !this.socket.destroyed) {
            this.socket.write(encodeRemoteConfigure(ATV_FEATURE_MASK));
          }
        }, 80);
      });

      sock.on("data", (chunk: Buffer) => {
        this.state.lastActivityAt = Date.now();
        try {
          for (const frame of this.decoder.push(chunk)) {
            const msg = decodeRemoteMessage(frame);
            this.handleFrame(msg, finishOk);
          }
        } catch (err) {
          this.emit("protocolError", err);
        }
      });

      sock.on("error", (err: NodeJS.ErrnoException) => {
        const msg = err.message || "";
        if (
          msg.includes("ALERT_CERTIFICATE_UNKNOWN") ||
          msg.includes("ALERT_BAD_CERTIFICATE") ||
          msg.includes("ALERT_UNKNOWN_CA") ||
          msg.includes("SSLV3_ALERT")
        ) {
          const revoked = new PairingRevokedError();
          this.emit("revoked", revoked);
          finishErr(revoked);
          return;
        }
        if (!settled) {
          finishErr(err);
        } else {
          this.state.connected = false;
          this.emit("state", { ...this.state });
          this.emit("disconnect", err);
        }
      });

      sock.on("close", () => {
        const wasConnected = this.state.connected;
        this.state.connected = false;
        if (!settled) {
          finishErr(new PairingRevokedError("TV closed port 6466 during handshake — pairing may have been removed."));
        } else if (wasConnected) {
          this.emit("state", { ...this.state });
          this.emit("disconnect");
        }
      });
    });
  }

  private handleFrame(msg: DecodedRemoteMessage, onReady: () => void): void {
    // 1. Immediate keepalive Ping -> Pong echo (prevents TV 10–15s disconnect!)
    if (msg.pingRequest) {
      this.socket?.write(encodeRemotePingResponse(msg.pingRequest.val1));
    }

    // 2. Handshake phase 1: TV sends RemoteConfigure -> reply RemoteConfigure
    if (msg.configure) {
      if (msg.configure.model) this.state.tvModel = msg.configure.model;
      if (msg.configure.vendor) this.state.tvVendor = msg.configure.vendor;
      if (!this.configured) {
        this.configured = true;
        this.socket?.write(encodeRemoteConfigure(ATV_FEATURE_MASK));
      }
    }

    // 3. Handshake phase 2: TV sends RemoteSetActive -> reply RemoteSetActive -> READY
    if (msg.setActive) {
      this.socket?.write(encodeRemoteSetActive(ATV_FEATURE_MASK));
      onReady();
    }

    // 4. Power state telemetry
    if (msg.remoteStart !== undefined) {
      this.state.poweredOn = msg.remoteStart.started;
      this.state.powerStateKnown = true;
      this.emit("powerState", msg.remoteStart.started);
      onReady(); // Some firmware builds emit RemoteStart immediately once ready
    }

    // 5. Volume & mute telemetry (proto3 omits zero/false scalar fields on the wire)
    if (msg.volumeState) {
      if (msg.volumeState.volumeMax !== undefined && msg.volumeState.volumeMax > 0) {
        this.state.volumeMax = msg.volumeState.volumeMax;
        this.state.volumeLevel = Math.min(msg.volumeState.volumeMax, msg.volumeState.volumeLevel ?? 0);
        this.state.volumeMuted = msg.volumeState.volumeMuted ?? false;
      } else {
        if (msg.volumeState.volumeLevel !== undefined) {
          this.state.volumeLevel =
            this.state.volumeMax && this.state.volumeMax > 0
              ? Math.min(this.state.volumeMax, msg.volumeState.volumeLevel)
              : msg.volumeState.volumeLevel;
        }
        if (msg.volumeState.volumeMuted !== undefined) {
          this.state.volumeMuted = msg.volumeState.volumeMuted;
        }
      }
      this.emit("volumeState", {
        volumeLevel: this.state.volumeLevel,
        volumeMax: this.state.volumeMax,
        volumeMuted: this.state.volumeMuted,
      });
    }

    // 6. Active app package & IME text field sync
    // Note: RemoteImeKeyInject (field 20) also fires on app switch with fieldCounter=0 when NO text field is focused!
    if (msg.imeState) {
      this.state.imeCounter = msg.imeState.imeCounter;
      this.state.fieldCounter = msg.imeState.fieldCounter;
      this.state.fieldValue = msg.imeState.fieldValue;
      this.state.fieldLabel = msg.imeState.fieldLabel;
      this.state.imeActive = Boolean(msg.imeState.fieldCounter > 0 || msg.imeState.fieldLabel);
      if (msg.imeState.appPackage) this.state.currentAppPackage = msg.imeState.appPackage;
      if (msg.imeState.appLabel) this.state.currentAppLabel = msg.imeState.appLabel;
    }

    if (msg.imeShowRequest) {
      this.state.fieldCounter = msg.imeShowRequest.fieldCounter;
      this.state.fieldValue = msg.imeShowRequest.fieldValue;
      this.state.imeActive = true;
    }

    if (msg.error?.hasError) {
      this.emit("remoteError", msg.error);
    }

    this.emit("state", { ...this.state });
  }

  async sendKey(keyCode: RemoteKeyCode | number, direction = RemoteDirection.SHORT): Promise<void> {
    await this.writeFrame(encodeRemoteKeyInject(keyCode, direction));
  }

  async sendAction(action: RemoteActionName): Promise<void> {
    if (action === "long_select") {
      await this.longPressKey(RemoteKeyCode.KEYCODE_DPAD_CENTER, 550);
      return;
    }
    if (action === "long_home") {
      await this.longPressKey(RemoteKeyCode.KEYCODE_HOME, 650);
      return;
    }
    const keyCode = ACTION_TO_KEYCODE[action];
    await this.sendKey(keyCode, RemoteDirection.SHORT);
  }

  /**
   * Sends START_LONG followed by guaranteed END_LONG so a key can never stay stuck repeating on the TV.
   */
  async longPressKey(keyCode: RemoteKeyCode | number, holdMs = 550): Promise<void> {
    this.activeLongPressKey = keyCode as RemoteKeyCode;
    await this.sendKey(keyCode, RemoteDirection.START_LONG);
    try {
      await new Promise((r) => setTimeout(r, holdMs));
    } finally {
      this.activeLongPressKey = null;
      if (this.socket && !this.socket.destroyed) {
        await this.sendKey(keyCode, RemoteDirection.END_LONG);
      }
    }
  }

  /**
   * Launches an HTTPS App Link or custom URI scheme directly on the TV without ADB (`field 90`).
   * Waits briefly (`120ms`) to surface an immediate `RemoteError` if no installed app handles the URI.
   */
  async launchAppLink(appLinkUri: string): Promise<{ rejectedByTv: boolean }> {
    let rejectedByTv = false;
    const onErr = () => {
      rejectedByTv = true;
    };
    this.once("remoteError", onErr);
    try {
      await this.writeFrame(encodeRemoteAppLinkLaunch(appLinkUri));
      await new Promise((r) => setTimeout(r, 120));
      return { rejectedByTv };
    } finally {
      this.removeListener("remoteError", onErr);
    }
  }

  /**
   * Sends text to the focused TV input field via `RemoteImeBatchEdit` if an Android InputConnection
   * (`EditText` / Gboard) is genuinely focused, falling back to paced KeyEvent injection for custom grids.
   */
  async sendText(text: string, mode: "replace" | "append" = "replace"): Promise<"ime" | "keycodes"> {
    if (this.state.imeActive && this.state.fieldCounter > 0) {
      const targetValue = mode === "append" ? `${this.state.fieldValue}${text}` : text;
      const prevLen = this.state.fieldValue.length;
      await this.writeFrame(
        encodeRemoteImeBatchEdit(this.state.imeCounter, this.state.fieldCounter, targetValue, prevLen)
      );
      this.state.fieldValue = targetValue;
      return "ime";
    }

    if (!canSendLosslessKeycodes(text)) {
      throw new Error(
        "Focus a text field on your TV first (so Gboard opens), or pair Wireless ADB in Discover & Manage TVs to send uppercase letters, passwords, or symbols without loss."
      );
    }

    // Fallback: emit lossless lowercase/digit/punctuation keycodes at 40ms pacing for custom search grids
    for (const ch of text) {
      const kc = charToKeyCode(ch);
      if (kc !== undefined) {
        await this.sendKey(kc, RemoteDirection.SHORT);
        await new Promise((r) => setTimeout(r, 40));
      }
    }
    return "keycodes";
  }

  /**
   * Waits for the TV's `RemoteStart` frame so callers (`sleep`, `wake`) know confirmed power state
   * rather than assuming default `poweredOn: true` before telemetry arrives.
   */
  waitForPowerState(timeoutMs = 450): Promise<boolean | undefined> {
    if (this.state.powerStateKnown) {
      return Promise.resolve(this.state.poweredOn);
    }
    return new Promise((resolve) => {
      const onPower = (started: boolean) => {
        clearTimeout(timer);
        resolve(started);
      };
      const timer = setTimeout(() => {
        this.removeListener("powerState", onPower);
        resolve(this.state.powerStateKnown ? this.state.poweredOn : undefined);
      }, timeoutMs);
      this.once("powerState", onPower);
    });
  }

  disconnect(): void {
    if (this.activeLongPressKey !== null && this.socket && !this.socket.destroyed) {
      try {
        this.socket.write(encodeRemoteKeyInject(this.activeLongPressKey, RemoteDirection.END_LONG));
      } catch {
        // Ignore teardown write errors
      }
      this.activeLongPressKey = null;
    }
    if (this.socket && !this.socket.destroyed) {
      this.socket.destroy();
    }
    this.socket = null;
    this.configured = false;
    this.state.connected = false;
    this.state.powerStateKnown = false;
    this.decoder.reset();
  }

  private writeFrame(frame: Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.destroyed) {
        reject(new Error("TV Remote socket is not connected."));
        return;
      }
      this.socket.write(frame, (err) => (err ? reject(err) : resolve()));
    });
  }
}
