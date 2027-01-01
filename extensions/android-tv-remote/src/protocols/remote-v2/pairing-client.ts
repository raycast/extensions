import tls from "node:tls";
import { ClientCertificate, computeCertSha256Hex, computePairingSecret } from "./cert-gen";
import {
  DecodedPairingMessage,
  PairingStatus,
  VarintFrameDecoder,
  decodePairingMessage,
  encodePairingConfiguration,
  encodePairingOption,
  encodePairingRequest,
  encodePairingSecret,
} from "./proto-wire";

export interface PairingSuccessResult {
  serverName: string;
  serverCertSha256: string;
}

/**
 * Manages the interactive two-step Polo v2 pairing ceremony on TCP/TLS port 6467:
 *  1. `startPinPrompt()` -> establishes mTLS, negotiates 6-hex-char PIN, triggers TV PIN overlay.
 *  2. `confirmPin(pin)` -> validates local PIN checksum, sends SHA-256 secret, pins TV certificate.
 */
export class AtvPairingSession {
  private socket: tls.TLSSocket | null = null;
  private decoder = new VarintFrameDecoder();
  private serverCertDer: Buffer | null = null;
  private serverCertSha256 = "";
  private serverName = "";
  private waiter: {
    resolve: (msg: DecodedPairingMessage) => void;
    reject: (err: Error) => void;
  } | null = null;
  private messageQueue: DecodedPairingMessage[] = [];
  private lastSocketError: Error | null = null;

  constructor(
    private readonly host: string,
    private readonly port: number = 6467,
    private readonly clientCert: ClientCertificate,
    private readonly clientDisplayName: string = "Raycast on Mac"
  ) {}

  async startPinPrompt(timeoutMs = 8000): Promise<{ serverName: string; serverCertSha256: string }> {
    await this.openTls(timeoutMs);

    // Step 1: PairingRequest -> PairingRequestAck
    await this.writeRaw(encodePairingRequest("raycast-android-tv", this.clientDisplayName));
    const reqAck = await this.nextMessage(timeoutMs);
    if (reqAck.status !== PairingStatus.STATUS_OK || !reqAck.pairingRequestAck) {
      throw new Error(`TV rejected pairing request (status ${reqAck.status})`);
    }
    this.serverName = reqAck.pairingRequestAck.serverName || this.host;

    // Step 2: PairingOption -> Server PairingOption
    await this.writeRaw(encodePairingOption());
    const optAck = await this.nextMessage(timeoutMs);
    if (optAck.status !== PairingStatus.STATUS_OK) {
      throw new Error(`TV rejected pairing options (status ${optAck.status})`);
    }

    // Step 3: PairingConfiguration -> PairingConfigurationAck (TV now renders 6-hex-char PIN)
    await this.writeRaw(encodePairingConfiguration());
    const cfgAck = await this.nextMessage(timeoutMs);
    if (cfgAck.status !== PairingStatus.STATUS_OK || !cfgAck.pairingConfigurationAck) {
      throw new Error(`TV failed to display pairing PIN (status ${cfgAck.status})`);
    }

    return {
      serverName: this.serverName,
      serverCertSha256: this.serverCertSha256,
    };
  }

  async confirmPin(hexPin6: string, timeoutMs = 8000): Promise<PairingSuccessResult> {
    if (!this.socket || this.socket.destroyed || !this.serverCertDer) {
      throw new Error("Pairing session expired — request a new PIN code from the TV.");
    }

    // Validates 1-byte checksum locally BEFORE sending over the wire
    const secretDigest = computePairingSecret(this.clientCert.certPem, this.serverCertDer, hexPin6);

    await this.writeRaw(encodePairingSecret(secretDigest));
    const secretAck = await this.nextMessage(timeoutMs);
    this.close();

    if (secretAck.status === PairingStatus.STATUS_BAD_SECRET) {
      throw new Error("TV rejected the pairing PIN (STATUS_BAD_SECRET). Please request a fresh PIN.");
    }
    if (secretAck.status !== PairingStatus.STATUS_OK || !secretAck.pairingSecretAck) {
      throw new Error(`Pairing failed on TV (status ${secretAck.status}).`);
    }

    return {
      serverName: this.serverName,
      serverCertSha256: this.serverCertSha256,
    };
  }

  close(): void {
    if (this.socket && !this.socket.destroyed) {
      this.socket.destroy();
    }
    this.socket = null;
    this.decoder.reset();
  }

  private openTls(timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.close();
          reject(
            new Error(
              `Timed out connecting to TV pairing port ${this.host}:${this.port}. Check Local Network permission for Raycast in macOS System Settings.`
            )
          );
        }
      }, timeoutMs);

      const sock = tls.connect({
        host: this.host,
        port: this.port,
        cert: this.clientCert.certPem,
        key: this.clientCert.keyPem,
        minVersion: "TLSv1.2",
        rejectUnauthorized: false, // Self-signed TV cert; pinned cryptographically via PIN SHA-256
      });
      this.socket = sock;

      sock.once("secureConnect", () => {
        if (settled) return;
        const peer = sock.getPeerCertificate(true);
        if (!peer || !peer.raw || peer.raw.length === 0) {
          settled = true;
          clearTimeout(timer);
          this.close();
          reject(new Error("TV did not present an X.509 certificate on port 6467."));
          return;
        }
        this.serverCertDer = Buffer.from(peer.raw);
        this.serverCertSha256 = computeCertSha256Hex(this.serverCertDer);
        settled = true;
        clearTimeout(timer);
        resolve();
      });

      sock.on("data", (chunk: Buffer) => {
        try {
          for (const frame of this.decoder.push(chunk)) {
            const decoded = decodePairingMessage(frame);
            if (this.waiter) {
              const w = this.waiter;
              this.waiter = null;
              w.resolve(decoded);
            } else {
              this.messageQueue.push(decoded);
            }
          }
        } catch (err) {
          const decodeErr = err instanceof Error ? err : new Error(String(err));
          this.lastSocketError = decodeErr;
          if (this.waiter) {
            const w = this.waiter;
            this.waiter = null;
            w.reject(decodeErr);
          }
          this.close();
        }
      });

      sock.on("error", (err) => {
        this.lastSocketError = err;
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
          reject(this.lastSocketError ?? new Error("TV closed pairing connection unexpectedly."));
        }
      });
    });
  }

  private writeRaw(buf: Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.destroyed) {
        reject(new Error("Pairing socket is closed."));
        return;
      }
      this.socket.write(buf, (err) => (err ? reject(err) : resolve()));
    });
  }

  private nextMessage(timeoutMs: number): Promise<DecodedPairingMessage> {
    if (this.messageQueue.length > 0) {
      return Promise.resolve(this.messageQueue.shift()!);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiter = null;
        reject(new Error("Timed out waiting for pairing response from TV."));
      }, timeoutMs);

      this.waiter = {
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
    });
  }
}
