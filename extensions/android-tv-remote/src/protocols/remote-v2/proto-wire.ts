import { RemoteDirection, RemoteKeyCode } from "./keycodes";

// ============================================================================
// Low-Level Protobuf v3 Wire Primitives (Zero External Dependencies)
// ============================================================================

const WIRE_VARINT = 0;
const WIRE_64BIT = 1;
const WIRE_LEN = 2;
const WIRE_32BIT = 5;

export function encodeVarint(value: number | bigint): Buffer {
  let n = typeof value === "bigint" ? BigInt.asUintN(64, value) : BigInt(value >>> 0);
  if (typeof value === "number" && value < 0) {
    // Protobuf int32 negative values sign-extend to 64-bit two's complement
    n = BigInt.asUintN(64, BigInt(value));
  }
  const bytes: number[] = [];
  while (n > 0x7fn) {
    bytes.push(Number(n & 0x7fn) | 0x80);
    n >>= 7n;
  }
  bytes.push(Number(n & 0x7fn));
  return Buffer.from(bytes);
}

export function decodeVarint(buf: Buffer, offset: number): { value: bigint; nextOffset: number } {
  let result = 0n;
  let shift = 0n;
  let pos = offset;

  while (pos < buf.length) {
    const b = buf[pos++];
    result |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) {
      return { value: result, nextOffset: pos };
    }
    shift += 7n;
    if (shift > 70n) {
      throw new Error("Malformed Protobuf varint (>10 bytes)");
    }
  }
  throw new Error("Truncated Protobuf varint");
}

function pbTag(fieldNumber: number, wireType: number): Buffer {
  return encodeVarint((fieldNumber << 3) | wireType);
}

export function pbVarintField(fieldNumber: number, value: number | boolean | undefined): Buffer {
  if (value === undefined) return Buffer.alloc(0);
  const num = typeof value === "boolean" ? (value ? 1 : 0) : value;
  return Buffer.concat([pbTag(fieldNumber, WIRE_VARINT), encodeVarint(num)]);
}

export function pbBytesField(fieldNumber: number, data: Buffer | Uint8Array | undefined): Buffer {
  if (!data) return Buffer.alloc(0);
  return Buffer.concat([pbTag(fieldNumber, WIRE_LEN), encodeVarint(data.length), Buffer.from(data)]);
}

export function pbStringField(fieldNumber: number, str: string | undefined): Buffer {
  if (str === undefined) return Buffer.alloc(0);
  return pbBytesField(fieldNumber, Buffer.from(str, "utf8"));
}

export function pbSubmessageField(fieldNumber: number, body: Buffer | undefined): Buffer {
  if (!body) return Buffer.alloc(0);
  return Buffer.concat([pbTag(fieldNumber, WIRE_LEN), encodeVarint(body.length), body]);
}

export interface ProtoField {
  fieldNumber: number;
  wireType: number;
  varint?: bigint;
  bytes?: Buffer;
}

export function parseProtoFields(buf: Buffer): ProtoField[] {
  const fields: ProtoField[] = [];
  let offset = 0;

  while (offset < buf.length) {
    const tagRes = decodeVarint(buf, offset);
    offset = tagRes.nextOffset;
    const tag = Number(tagRes.value);
    const fieldNumber = tag >>> 3;
    const wireType = tag & 0x07;

    if (wireType === WIRE_VARINT) {
      const valRes = decodeVarint(buf, offset);
      offset = valRes.nextOffset;
      fields.push({ fieldNumber, wireType, varint: valRes.value });
    } else if (wireType === WIRE_LEN) {
      const lenRes = decodeVarint(buf, offset);
      offset = lenRes.nextOffset;
      const len = Number(lenRes.value);
      if (offset + len > buf.length) {
        throw new Error(`Truncated length-delimited Protobuf field ${fieldNumber}`);
      }
      fields.push({ fieldNumber, wireType, bytes: buf.subarray(offset, offset + len) });
      offset += len;
    } else if (wireType === WIRE_64BIT) {
      if (offset + 8 > buf.length) throw new Error("Truncated 64-bit Protobuf field");
      fields.push({ fieldNumber, wireType, bytes: buf.subarray(offset, offset + 8) });
      offset += 8;
    } else if (wireType === WIRE_32BIT) {
      if (offset + 4 > buf.length) throw new Error("Truncated 32-bit Protobuf field");
      fields.push({ fieldNumber, wireType, bytes: buf.subarray(offset, offset + 4) });
      offset += 4;
    } else {
      throw new Error(`Unsupported Protobuf wireType ${wireType} on field ${fieldNumber}`);
    }
  }

  return fields;
}

function asInt32(v: bigint | undefined): number {
  if (v === undefined) return 0;
  return Number(BigInt.asIntN(32, v));
}

function asUint32(v: bigint | undefined): number {
  if (v === undefined) return 0;
  return Number(BigInt.asUintN(32, v));
}

// ============================================================================
// Length-Prefixed Varint Stream Framer (Used on Ports 6466 & 6467)
// ============================================================================

export function encodeVarintFrame(payload: Buffer): Buffer {
  return Buffer.concat([encodeVarint(payload.length), payload]);
}

const MAX_REMOTE_FRAME_BYTES = 1_048_576; // 1 MB hard ceiling

export class VarintFrameDecoder {
  private buf = Buffer.alloc(0);

  push(chunk: Buffer): Buffer[] {
    this.buf = Buffer.concat([this.buf, chunk]);
    if (this.buf.length > MAX_REMOTE_FRAME_BYTES * 2) {
      this.reset();
      throw new Error("Remote protocol buffer exceeded maximum allowed size");
    }

    const frames: Buffer[] = [];

    while (this.buf.length > 0) {
      let msgLen = 0n;
      let shift = 0n;
      let varintBytes = 0;
      let complete = false;

      for (let i = 0; i < this.buf.length; i++) {
        if (i >= 5) {
          this.reset();
          throw new Error("Malformed Remote protocol frame: varint length header exceeds 5 bytes");
        }
        const b = this.buf[i];
        // On the 5th byte, any bit above 0x0f overflows uint32
        if (i === 4 && (b & 0xf0) !== 0) {
          this.reset();
          throw new Error("Malformed Remote protocol frame: overflowing frame length");
        }
        msgLen |= BigInt(b & 0x7f) << shift;
        varintBytes++;
        if ((b & 0x80) === 0) {
          // Reject overlong / non-canonical varints where trailing byte is 0x00 for multi-byte header
          if (varintBytes > 1 && b === 0) {
            this.reset();
            throw new Error("Malformed Remote protocol frame: overlong varint length encoding");
          }
          complete = true;
          break;
        }
        shift += 7n;
      }

      if (!complete) break;

      const payloadLen = Number(msgLen);
      if (!Number.isSafeInteger(payloadLen) || payloadLen < 0 || payloadLen > MAX_REMOTE_FRAME_BYTES) {
        this.reset();
        throw new Error(`Invalid Remote protocol frame size: ${payloadLen}`);
      }

      if (this.buf.length < varintBytes + payloadLen) break;

      frames.push(this.buf.subarray(varintBytes, varintBytes + payloadLen));
      this.buf = this.buf.subarray(varintBytes + payloadLen);
    }

    return frames;
  }

  reset(): void {
    this.buf = Buffer.alloc(0);
  }
}

// ============================================================================
// Port 6467 Polo Pairing Schemas (pairingmessage.proto)
// ============================================================================

export enum PairingStatus {
  UNKNOWN = 0,
  STATUS_OK = 200,
  STATUS_ERROR = 400,
  STATUS_BAD_CONFIGURATION = 401,
  STATUS_BAD_SECRET = 402,
}

export enum PairingEncodingType {
  UNKNOWN = 0,
  ALPHANUMERIC = 1,
  NUMERIC = 2,
  HEXADECIMAL = 3,
  QRCODE = 4,
}

export enum PairingRoleType {
  UNKNOWN = 0,
  INPUT = 1,
  OUTPUT = 2,
}

export interface DecodedPairingMessage {
  protocolVersion: number;
  status: PairingStatus;
  pairingRequestAck?: { serverName: string };
  pairingOption?: {
    preferredRole: PairingRoleType;
    inputEncodings: Array<{ type: PairingEncodingType; symbolLength: number }>;
    outputEncodings: Array<{ type: PairingEncodingType; symbolLength: number }>;
  };
  pairingConfigurationAck?: boolean;
  pairingSecretAck?: { secret: Buffer };
}

export function encodePairingRequest(serviceName: string, clientName: string): Buffer {
  const reqBody = Buffer.concat([pbStringField(1, serviceName), pbStringField(2, clientName)]);
  const msg = Buffer.concat([
    pbVarintField(1, 2), // protocol_version = 2
    pbVarintField(2, PairingStatus.STATUS_OK),
    pbSubmessageField(10, reqBody),
  ]);
  return encodeVarintFrame(msg);
}

export function encodePairingOption(): Buffer {
  const encoding = Buffer.concat([
    pbVarintField(1, PairingEncodingType.HEXADECIMAL),
    pbVarintField(2, 6), // 6-char hex PIN
  ]);
  const optionBody = Buffer.concat([
    pbSubmessageField(1, encoding), // input_encodings
    pbVarintField(3, PairingRoleType.INPUT), // preferred_role = INPUT (client enters PIN)
  ]);
  const msg = Buffer.concat([
    pbVarintField(1, 2),
    pbVarintField(2, PairingStatus.STATUS_OK),
    pbSubmessageField(20, optionBody),
  ]);
  return encodeVarintFrame(msg);
}

export function encodePairingConfiguration(): Buffer {
  const encoding = Buffer.concat([pbVarintField(1, PairingEncodingType.HEXADECIMAL), pbVarintField(2, 6)]);
  const configBody = Buffer.concat([
    pbSubmessageField(1, encoding),
    pbVarintField(2, PairingRoleType.INPUT), // client_role = INPUT
  ]);
  const msg = Buffer.concat([
    pbVarintField(1, 2),
    pbVarintField(2, PairingStatus.STATUS_OK),
    pbSubmessageField(30, configBody),
  ]);
  return encodeVarintFrame(msg);
}

export function encodePairingSecret(secretDigest32: Buffer): Buffer {
  const secretBody = pbBytesField(1, secretDigest32);
  const msg = Buffer.concat([
    pbVarintField(1, 2),
    pbVarintField(2, PairingStatus.STATUS_OK),
    pbSubmessageField(40, secretBody),
  ]);
  return encodeVarintFrame(msg);
}

function parsePairingEncoding(buf: Buffer): { type: PairingEncodingType; symbolLength: number } {
  let type = PairingEncodingType.UNKNOWN;
  let symbolLength = 0;
  for (const f of parseProtoFields(buf)) {
    if (f.fieldNumber === 1) type = asInt32(f.varint);
    if (f.fieldNumber === 2) symbolLength = asUint32(f.varint);
  }
  return { type, symbolLength };
}

export function decodePairingMessage(frame: Buffer): DecodedPairingMessage {
  const out: DecodedPairingMessage = {
    protocolVersion: 2,
    status: PairingStatus.UNKNOWN,
  };

  for (const f of parseProtoFields(frame)) {
    switch (f.fieldNumber) {
      case 1:
        out.protocolVersion = asInt32(f.varint);
        break;
      case 2:
        out.status = asInt32(f.varint);
        break;
      case 11: {
        // PairingRequestAck
        let serverName = "";
        if (f.bytes) {
          for (const sf of parseProtoFields(f.bytes)) {
            if (sf.fieldNumber === 1 && sf.bytes) serverName = sf.bytes.toString("utf8");
          }
        }
        out.pairingRequestAck = { serverName };
        break;
      }
      case 20: {
        // PairingOption
        const inputEncodings: Array<{ type: PairingEncodingType; symbolLength: number }> = [];
        const outputEncodings: Array<{ type: PairingEncodingType; symbolLength: number }> = [];
        let preferredRole = PairingRoleType.UNKNOWN;
        if (f.bytes) {
          for (const sf of parseProtoFields(f.bytes)) {
            if (sf.fieldNumber === 1 && sf.bytes) inputEncodings.push(parsePairingEncoding(sf.bytes));
            if (sf.fieldNumber === 2 && sf.bytes) outputEncodings.push(parsePairingEncoding(sf.bytes));
            if (sf.fieldNumber === 3) preferredRole = asInt32(sf.varint);
          }
        }
        out.pairingOption = { preferredRole, inputEncodings, outputEncodings };
        break;
      }
      case 31:
        out.pairingConfigurationAck = true;
        break;
      case 41: {
        let secret: Buffer = Buffer.alloc(0);
        if (f.bytes) {
          for (const sf of parseProtoFields(f.bytes)) {
            if (sf.fieldNumber === 1 && sf.bytes) secret = Buffer.from(sf.bytes);
          }
        }
        out.pairingSecretAck = { secret };
        break;
      }
    }
  }

  return out;
}

// ============================================================================
// Port 6466 Operational Schemas (remotemessage.proto)
// ============================================================================

/**
 * Feature bitmask: PING(2) | KEY(4) | IME(8) | POWER(32) | VOLUME(64) | APP_LINK(512) = 622
 */
export const ATV_FEATURE_MASK = 622;

export interface DecodedRemoteMessage {
  configure?: {
    features: number;
    model?: string;
    vendor?: string;
    osVersion?: string;
    packageName?: string;
    appVersion?: string;
  };
  setActive?: { active: number };
  error?: { hasError: boolean };
  pingRequest?: { val1: number; val2: number };
  pingResponse?: { val1: number };
  imeState?: {
    imeCounter: number;
    appPackage?: string;
    appLabel?: string;
    fieldCounter: number;
    fieldValue: string;
    fieldLabel?: string;
  };
  imeShowRequest?: {
    fieldCounter: number;
    fieldValue: string;
  };
  remoteStart?: { started: boolean };
  volumeState?: {
    playerModel?: string;
    volumeMax?: number;
    volumeLevel?: number;
    volumeMuted?: boolean;
  };
}

export function encodeRemoteConfigure(
  features = ATV_FEATURE_MASK,
  deviceInfo = {
    model: "Mac",
    vendor: "Raycast",
    osVersion: "15.0",
    packageName: "com.raycast.android-tv-remote",
    appVersion: "1.0.0",
  }
): Buffer {
  const infoBody = Buffer.concat([
    pbStringField(1, deviceInfo.model),
    pbStringField(2, deviceInfo.vendor),
    pbVarintField(3, 1),
    pbStringField(4, deviceInfo.osVersion),
    pbStringField(5, deviceInfo.packageName),
    pbStringField(6, deviceInfo.appVersion),
  ]);
  const cfgBody = Buffer.concat([pbVarintField(1, features), pbSubmessageField(2, infoBody)]);
  return encodeVarintFrame(pbSubmessageField(1, cfgBody));
}

export function encodeRemoteSetActive(active = ATV_FEATURE_MASK): Buffer {
  const body = pbVarintField(1, active);
  return encodeVarintFrame(pbSubmessageField(2, body));
}

export function encodeRemotePingResponse(val1: number): Buffer {
  const body = pbVarintField(1, val1);
  return encodeVarintFrame(pbSubmessageField(9, body));
}

export function encodeRemoteKeyInject(keyCode: RemoteKeyCode | number, direction = RemoteDirection.SHORT): Buffer {
  const body = Buffer.concat([pbVarintField(1, keyCode), pbVarintField(2, direction)]);
  return encodeVarintFrame(pbSubmessageField(10, body));
}

export function encodeRemoteAppLinkLaunch(appLinkUri: string): Buffer {
  const body = pbStringField(1, appLinkUri);
  return encodeVarintFrame(pbSubmessageField(90, body));
}

export function encodeRemoteImeBatchEdit(
  imeCounter: number,
  fieldCounter: number,
  newText: string,
  existingLength = 0
): Buffer {
  // Verified from tronikos/androidtvremote2: RemoteEditInfo.insert = 1 (standard insert/replace operation)
  const endIdx = Math.max(0, newText.length > 0 ? Math.max(existingLength, newText.length - 1) : existingLength);
  const imeObj = Buffer.concat([
    pbVarintField(1, 0), // start = 0
    pbVarintField(2, endIdx), // end
    pbStringField(3, newText), // value
  ]);
  const editInfo = Buffer.concat([
    pbVarintField(1, 1), // insert = 1 (NOT 2!)
    pbSubmessageField(2, imeObj),
  ]);
  const batchBody = Buffer.concat([
    pbVarintField(1, imeCounter),
    pbVarintField(2, fieldCounter),
    pbSubmessageField(3, editInfo),
  ]);
  return encodeVarintFrame(pbSubmessageField(21, batchBody));
}

function parseTextFieldStatus(buf: Buffer): { counterField: number; value: string; label?: string } {
  let counterField = 0;
  let value = "";
  let label: string | undefined;
  for (const f of parseProtoFields(buf)) {
    if (f.fieldNumber === 1) counterField = asInt32(f.varint);
    if (f.fieldNumber === 2 && f.bytes) value = f.bytes.toString("utf8");
    if (f.fieldNumber === 6 && f.bytes) label = f.bytes.toString("utf8");
  }
  return { counterField, value, label };
}

export function decodeRemoteMessage(frame: Buffer): DecodedRemoteMessage {
  const out: DecodedRemoteMessage = {};

  for (const f of parseProtoFields(frame)) {
    switch (f.fieldNumber) {
      case 1: {
        // RemoteConfigure
        let features = 0;
        let model: string | undefined;
        let vendor: string | undefined;
        let osVersion: string | undefined;
        let packageName: string | undefined;
        let appVersion: string | undefined;
        if (f.bytes) {
          for (const cf of parseProtoFields(f.bytes)) {
            if (cf.fieldNumber === 1) features = asInt32(cf.varint);
            if (cf.fieldNumber === 2 && cf.bytes) {
              for (const df of parseProtoFields(cf.bytes)) {
                if (df.fieldNumber === 1 && df.bytes) model = df.bytes.toString("utf8");
                if (df.fieldNumber === 2 && df.bytes) vendor = df.bytes.toString("utf8");
                if (df.fieldNumber === 4 && df.bytes) osVersion = df.bytes.toString("utf8");
                if (df.fieldNumber === 5 && df.bytes) packageName = df.bytes.toString("utf8");
                if (df.fieldNumber === 6 && df.bytes) appVersion = df.bytes.toString("utf8");
              }
            }
          }
        }
        out.configure = { features, model, vendor, osVersion, packageName, appVersion };
        break;
      }
      case 2: {
        // RemoteSetActive
        let active = 0;
        if (f.bytes) {
          for (const sf of parseProtoFields(f.bytes)) {
            if (sf.fieldNumber === 1) active = asInt32(sf.varint);
          }
        }
        out.setActive = { active };
        break;
      }
      case 3: {
        // RemoteError
        let hasError = true;
        if (f.bytes) {
          for (const ef of parseProtoFields(f.bytes)) {
            if (ef.fieldNumber === 1) hasError = Boolean(ef.varint);
          }
        }
        out.error = { hasError };
        break;
      }
      case 8: {
        // RemotePingRequest
        let val1 = 0;
        let val2 = 0;
        if (f.bytes) {
          for (const pf of parseProtoFields(f.bytes)) {
            if (pf.fieldNumber === 1) val1 = asInt32(pf.varint);
            if (pf.fieldNumber === 2) val2 = asInt32(pf.varint);
          }
        }
        out.pingRequest = { val1, val2 };
        break;
      }
      case 9: {
        // RemotePingResponse
        let val1 = 0;
        if (f.bytes) {
          for (const pf of parseProtoFields(f.bytes)) {
            if (pf.fieldNumber === 1) val1 = asInt32(pf.varint);
          }
        }
        out.pingResponse = { val1 };
        break;
      }
      case 20: {
        // RemoteImeKeyInject (carries app_package & active text field state)
        let imeCounter = 0;
        let appPackage: string | undefined;
        let appLabel: string | undefined;
        let fieldCounter = 0;
        let fieldValue = "";
        let fieldLabel: string | undefined;

        if (f.bytes) {
          for (const imf of parseProtoFields(f.bytes)) {
            if (imf.fieldNumber === 1 && imf.bytes) {
              for (const af of parseProtoFields(imf.bytes)) {
                if (af.fieldNumber === 1) imeCounter = asInt32(af.varint);
                if (af.fieldNumber === 10 && af.bytes) appLabel = af.bytes.toString("utf8");
                if (af.fieldNumber === 12 && af.bytes) appPackage = af.bytes.toString("utf8");
              }
            }
            if (imf.fieldNumber === 2 && imf.bytes) {
              const tf = parseTextFieldStatus(imf.bytes);
              fieldCounter = tf.counterField;
              fieldValue = tf.value;
              fieldLabel = tf.label;
            }
          }
        }
        out.imeState = { imeCounter, appPackage, appLabel, fieldCounter, fieldValue, fieldLabel };
        break;
      }
      case 22: {
        // RemoteImeShowRequest
        if (f.bytes) {
          for (const sf of parseProtoFields(f.bytes)) {
            if (sf.fieldNumber === 2 && sf.bytes) {
              const tf = parseTextFieldStatus(sf.bytes);
              out.imeShowRequest = { fieldCounter: tf.counterField, fieldValue: tf.value };
            }
          }
        }
        break;
      }
      case 40: {
        // RemoteStart
        let started = false;
        if (f.bytes) {
          for (const sf of parseProtoFields(f.bytes)) {
            if (sf.fieldNumber === 1) started = Boolean(sf.varint);
          }
        }
        out.remoteStart = { started };
        break;
      }
      case 50: {
        // RemoteSetVolumeLevel
        let playerModel: string | undefined;
        let volumeMax: number | undefined;
        let volumeLevel: number | undefined;
        let volumeMuted: boolean | undefined;
        if (f.bytes) {
          for (const vf of parseProtoFields(f.bytes)) {
            if (vf.fieldNumber === 3 && vf.bytes) playerModel = vf.bytes.toString("utf8");
            if (vf.fieldNumber === 6) volumeMax = asUint32(vf.varint);
            if (vf.fieldNumber === 7) volumeLevel = asUint32(vf.varint);
            if (vf.fieldNumber === 8) volumeMuted = Boolean(vf.varint);
          }
        }
        out.volumeState = { playerModel, volumeMax, volumeLevel, volumeMuted };
        break;
      }
    }
  }

  return out;
}
