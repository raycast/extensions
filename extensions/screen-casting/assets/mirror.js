// Detached Cast Streaming (screen mirroring) worker: the same protocol Chrome uses for tab/screen casting.
// Usage: node mirror.js <configJson>
//
// 1. Launch the mirroring receiver app on the device and negotiate the streams (OFFER / ANSWER).
// 2. Encode the screen: natively (cfg.helper: ScreenCaptureKit + VideoToolbox, plus Opus system audio) or with ffmpeg
//    (cfg.ffmpeg: H.264 or VP8).
// 3. Encrypt each frame (AES-128-CTR), split it into Cast RTP packets and send them over UDP.
// 4. Send RTCP sender reports (needed for playout timing) and resend packets the device reports lost.
//
// Progress is written as JSON to cfg.statusFile: {state: "streaming"} or {state: "error", stage, message}.
const crypto = require("crypto");
const dgram = require("dgram");
const fs = require("fs");
const { spawn } = require("child_process");
const { performance } = require("perf_hooks");
const { CastClient, NS, MIRRORING_RECEIVER, LAUNCH_TIMEOUT_MS } = require("./castv2.js");

const cfg = JSON.parse(process.argv[2]);
const log = (line) => fs.appendFileSync(cfg.castLog, `${new Date().toISOString()} [mirror] ${line}\n`);
// While a receiver relaunch is in flight, every status write says until when at the latest, so Stop Casting waits for
// it (see shutdown and killOwned in src/lib/stream.ts) whichever update wrote the file last.
let relaunchUntil = 0;
const setStatus = (obj) =>
  fs.writeFileSync(cfg.statusFile, JSON.stringify(relaunchUntil ? { ...obj, relaunchUntil } : obj));

// --- Session state ---------------------------------------------------------------------------
// Receiver playout buffer ("target delay"): room for a resend or two on Wi-Fi. In auto mode it starts here
// and is adjusted at runtime (see monitor) via the adaptive playout delay RTP extension.
const AUTO = !!cfg.auto;
const NATIVE = !!cfg.helper;
let targetDelayMs = cfg.targetDelayMs ?? 200;
// Frame rate, picture size and bitrate: what we offer, lowered to the receiver's limits once it answers.
let fps = cfg.fps ?? 60;
let maxWidth = 1920;
let maxHeight = 1080;
let maxBitrate = 12_000_000;
let bitrate = 8_000_000; // native encoder: adjusted live (see adaptBitrate); ffmpeg: fixed
let minBitrate = 1_500_000;
const AUDIO_BITRATE = 128_000;
const MAX_PACKET = 1400; // whole RTP packet; stays under typical MTUs, including VPNs
const RTP_HEADER = 12;
const CAST_HEADER = 7; // flags, frame id, packet id, max packet id, reference frame id
const DELAY_EXTENSION = 4; // adaptive playout delay: type 1, size 2, delay in ms
const MAX_PAYLOAD = MAX_PACKET - RTP_HEADER - CAST_HEADER - DELAY_EXTENSION;

let stage = "connect";
let streaming = false;
let stopping = false;
let client, session, udp, encoder, srTimer, pacer, tuner, frameWatchdog;
let launching = null; // the receiver relaunch in progress, if any (see restartStreams)

function shutdown(code, reason) {
  if (stopping) return;
  stopping = true;
  log(`shutdown: ${reason}`);
  clearInterval(srTimer);
  clearInterval(pacer);
  clearInterval(tuner);
  clearTimeout(frameWatchdog);
  try {
    encoder?.kill();
  } catch {
    // already gone
  }
  // A relaunch in progress (restartStreams) will still open a new receiver session: wait for it and stop that one
  // too. The launch times out on its own (LAUNCH_TIMEOUT_MS); the extension waits for us until then (the status file
  // says until when; see killOwned in src/lib/stream.ts).
  const settled = launching ? launching.catch(() => undefined) : Promise.resolve();
  settled.then((launched) => {
    if (launched && launched.sessionId !== session?.sessionId) stopSession(launched);
    finishShutdown(code, session);
  });
}

function stopSession(s) {
  try {
    client.send("receiver-0", NS.receiver, { type: "STOP", sessionId: s.sessionId, requestId: 1e6 + 1 });
  } catch {
    // connection already gone
  }
}

function finishShutdown(code, lastSession) {
  if (lastSession) stopSession(lastSession);
  setTimeout(() => {
    client?.close();
    try {
      udp?.close();
    } catch {
      // already closed
    }
    process.exit(code);
  }, 300);
}

/**
 * What the extension should try after this failure (see startMirror in src/lib/stream.ts): "ffmpeg" when the
 * native encoder couldn't start or the device declined its codec, "video-stream" when the device can't mirror,
 * "permission" when screen recording is denied; nothing when no fallback would help.
 */
function nextStep() {
  if (stage === "permission") return "permission";
  if (stage === "encoder") return "ffmpeg";
  if (stage === "offer") return NATIVE ? "ffmpeg" : "video-stream";
  if (stage === "launch") return "video-stream";
  return undefined;
}

function fail(err) {
  const message = err instanceof Error ? err.message : String(err);
  if (!streaming) setStatus({ state: "error", stage, next: nextStep(), message });
  shutdown(1, `${stage}: ${err instanceof Error ? err.stack : message}`);
}

for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => shutdown(0, sig));
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);

// --- RTP streams ---------------------------------------------------------------------------------
// Video and audio are separate RTP streams, each with its own SSRC, AES key, frame ids and acks.
// Payload types are the ones Chrome uses.
function createRtpStream(kind, payloadType, clockRate) {
  return {
    kind,
    payloadType,
    clockRate,
    ssrc: crypto.randomInt(1, 2 ** 31),
    aesKey: crypto.randomBytes(16),
    aesIvMask: crypto.randomBytes(16),
    rtpBase: crypto.randomInt(0, 2 ** 31),
    seq: crypto.randomInt(0, 65536),
    nextFrameId: 0,
    lastAckedFrameId: -1,
    lastAckProgressAt: 0,
    lastCaptureMs: -Infinity,
    history: new Map(), // frame id -> { id, payload, isKey, rtpTs, count, delayMs, sentAt, resentAt[] }
    packetsSent: 0,
    octetsSent: 0,
    delayChangeFrameId: -1, // first frame announcing the current target delay (see buildPacket)
    stalled: false,
    gaveUp: false, // stalled so long that resending stopped (see checkStall)
    stats: newStats(),
  };
}
function newStats() {
  return { frames: 0, bytes: 0, packets: 0, resent: 0, feedback: 0, lostKeys: new Set(), ackMs: [] };
}
const video = createRtpStream("video", 96, 90_000);
let audio = cfg.audio && NATIVE ? createRtpStream("audio", 127, 48_000) : null; // dropped if the receiver declines
let streams = audio ? [video, audio] : [video];

// --- Crypto: AES-128-CTR per frame; nonce = IV mask XOR frame id (big-endian, bytes 8..11) ------
function encryptFrame(stream, data, frameId) {
  const iv = Buffer.from(stream.aesIvMask);
  iv[8] ^= (frameId >>> 24) & 0xff;
  iv[9] ^= (frameId >>> 16) & 0xff;
  iv[10] ^= (frameId >>> 8) & 0xff;
  iv[11] ^= frameId & 0xff;
  const cipher = crypto.createCipheriv("aes-128-ctr", stream.aesKey, iv);
  return cipher.update(data); // CTR: same length as the input, final() adds nothing
}

// --- Clock: one monotonic clock for RTP timestamps and the NTP times in sender reports ----------
// Both streams map their RTP clocks to the same NTP clock, which is what lets the receiver keep lip sync.
const rtpAt = (stream, ms) => (stream.rtpBase + Math.round((ms * stream.clockRate) / 1000)) >>> 0;
function ntpAt(ms) {
  const wall = performance.timeOrigin + ms;
  const secs = Math.floor(wall / 1000);
  return { sec: (secs + 2208988800) >>> 0, frac: Math.floor(((wall - secs * 1000) / 1000) * 2 ** 32) >>> 0 };
}

// --- RTP packetizer, pacing and retransmission -------------------------------------------------
// Frames are kept (encrypted) for retransmission and packetized at send time, so a resend always
// follows the current rules (e.g. whether the delay extension may be used).
let waitForKeyFrame = false; // video only: dropping delta frames until the next key frame
// Frames sent but not yet acked, at most: the frame id is 8 bits on the wire, so beyond this it becomes ambiguous.
const MAX_IN_FLIGHT = 90;
let keyFrameRequestedAt = -Infinity;
/** Ask the encoder for a key frame, at most once a second (each one is large, and the encoder needs time). */
function requestKeyFrame(now) {
  if (now - keyFrameRequestedAt < 1000) return;
  keyFrameRequestedAt = now;
  encoder.requestKeyFrame();
}
const queue = []; // paced send queue of { stream, frame, packetId }

// Adaptive playout delay: announced on the first packet of frames after a change, like Chrome's
// sender, until the receiver acks one of them (or for at most ANNOUNCE_FRAMES frames).
const ANNOUNCE_FRAMES = 30;
let delayExtensionOk = true; // turned off if the receiver stalls right after a change

function buildPacket(stream, frame, p) {
  const ext = p === 0 && frame.delayMs > 0 && delayExtensionOk;
  const header = Buffer.alloc(RTP_HEADER + CAST_HEADER + (ext ? DELAY_EXTENSION : 0));
  header[0] = 0x80; // RTP v2
  header[1] = (p === frame.count - 1 ? 0x80 : 0) | stream.payloadType; // marker on the frame's last packet
  header.writeUInt16BE(stream.seq, 2);
  stream.seq = (stream.seq + 1) & 0xffff; // every transmission gets a fresh sequence number
  header.writeUInt32BE(frame.rtpTs, 4);
  header.writeUInt32BE(stream.ssrc, 8);
  header[12] = (frame.isKey ? 0x80 : 0) | 0x40 | (ext ? 1 : 0); // key flag | has reference id | extensions
  header[13] = frame.id & 0xff;
  header.writeUInt16BE(p, 14);
  header.writeUInt16BE(frame.count - 1, 16);
  header[18] = (frame.isKey ? frame.id : frame.id - 1) & 0xff; // what this frame depends on
  if (ext) {
    header.writeUInt16BE((1 << 10) | 2, 19); // extension type 1 (adaptive playout delay), 2 bytes
    header.writeUInt16BE(frame.delayMs, 21);
  }
  return [header, frame.payload.subarray(p * MAX_PAYLOAD, (p + 1) * MAX_PAYLOAD)];
}

function sendNow({ stream, frame, packetId }) {
  const [header, payload] = buildPacket(stream, frame, packetId);
  udp.send([header, payload], udpPort, cfg.host);
  stream.packetsSent++;
  stream.octetsSent += header.length + payload.length - RTP_HEADER;
  stream.stats.packets++;
}

// Bursting a whole key frame (100+ packets) at once overflows Wi-Fi and receiver buffers, so pace it.
function drain() {
  for (let i = 0; i < 24 && queue.length; i++) sendNow(queue.shift());
}
function startPacer() {
  pacer = setInterval(drain, 2);
}

/** Queue a retransmission, unless that packet was just resent (receivers repeat NACKs every few ms). */
const MAX_QUEUE = 4000; // packets (~5.6 MB); retransmissions beyond this are dropped rather than buffered
function resend(stream, frame, packetId, now) {
  if (packetId >= frame.count || queue.length >= MAX_QUEUE) return;
  if (now - (frame.resentAt[packetId] ?? 0) < 40) return;
  frame.resentAt[packetId] = now;
  queue.unshift({ stream, frame, packetId });
  stream.stats.resent++;
}

function sendFrame(stream, data, isKey, captureMs) {
  if (restarting) return;
  const now = performance.now();
  const behind = stream.lastAckedFrameId >= 0 && stream.nextFrameId - stream.lastAckedFrameId > MAX_IN_FLIGHT;
  if (stream === video) {
    // Too far behind the receiver's acks: drop every frame until the acks catch up, then restart the decoder
    // from a key frame (the dropped frames are references the receiver will never get).
    if (behind) waitForKeyFrame = true;
    if (waitForKeyFrame && (behind || !isKey)) {
      requestKeyFrame(now);
      return;
    }
    waitForKeyFrame = false;
  } else if (behind) {
    return; // audio frames stand alone, so just skip them until the receiver's acks catch up
  }

  // Nothing was waiting for an ack (e.g. audio after a silence): restart the stall clock from this frame.
  if (stream.nextFrameId - 1 === stream.lastAckedFrameId) stream.lastAckProgressAt = now;
  // RTP timestamps must never go backwards, even when the clock mapping or capture times jitter.
  captureMs = Math.max(captureMs, stream.lastCaptureMs + 1000 / stream.clockRate);
  stream.lastCaptureMs = captureMs;
  const id = stream.nextFrameId++;
  const payload = encryptFrame(stream, data, id);
  const announce =
    delayExtensionOk &&
    stream.delayChangeFrameId >= 0 &&
    stream.lastAckedFrameId < stream.delayChangeFrameId &&
    id - stream.delayChangeFrameId < ANNOUNCE_FRAMES;
  const frame = {
    id,
    payload,
    isKey,
    rtpTs: rtpAt(stream, captureMs),
    count: Math.max(1, Math.ceil(payload.length / MAX_PAYLOAD)),
    delayMs: announce ? targetDelayMs : 0,
    sentAt: now,
    resentAt: [],
  };
  stream.history.set(id, frame);
  stream.history.delete(id - 200);
  stream.stats.frames++;
  stream.stats.bytes += data.length;
  for (let p = 0; p < frame.count; p++) queue.push({ stream, frame, packetId: p });
  drain(); // don't wait for the next pacer tick

  if (!streaming && stream === video) {
    streaming = true;
    clearTimeout(frameWatchdog);
    setStatus({ state: "streaming", codec: cfg.codec, castSessionId: session.sessionId });
    log(`first frame sent (${isKey ? "key" : "delta"}, ${data.length} bytes)`);
  }
}

// --- Health monitor, auto latency and adaptive bitrate -------------------------------------------
// Every second: log a stats line, recover from stalls, adapt the bitrate (native encoder) and, in auto
// mode, tune the playout delay. Back off quickly when the network struggles; recover slowly once it's clean.
const AUTO_MIN_MS = 80;
let autoMaxMs = 600; // lowered to the receiver's maxDelay, if it gives one
const AUTO_CLEAN_MS = cfg.autoCleanMs ?? 10000; // calm period required before lowering
let lastChangeAt = 0;
let cleanSince = 0;
let bitrateChangedAt = 0;
let bitrateCleanSince = 0;

function setTargetDelay(ms, why) {
  const next = Math.round(Math.min(autoMaxMs, Math.max(AUTO_MIN_MS, ms)));
  if (next === targetDelayMs) return;
  log(`auto latency: ${targetDelayMs} -> ${next} ms (${why})`);
  targetDelayMs = next;
  for (const s of streams) s.delayChangeFrameId = s.nextFrameId;
  lastChangeAt = performance.now();
  setStatus({ state: "streaming", codec: cfg.codec, castSessionId: session.sessionId, targetDelayMs });
}

function setBitrate(bps, why) {
  const next = Math.round(Math.min(maxBitrate, Math.max(minBitrate, bps)));
  if (next === bitrate) return;
  log(`bitrate: ${Math.round(bitrate / 1000)} -> ${Math.round(next / 1000)} kbps (${why})`);
  bitrate = next;
  bitrateChangedAt = performance.now();
  encoder.setBitrate(next);
}

function checkStall(stream, now) {
  const inFlight = stream.nextFrameId - 1 - stream.lastAckedFrameId;
  const silentFor = now - stream.lastAckProgressAt;
  if (inFlight <= 0 || silentFor < Math.max(1000, targetDelayMs * 3)) {
    if (stream.stalled) log(`${stream.kind} recovered after stall`);
    stream.stalled = false;
    stream.gaveUp = false;
    return;
  }
  if (!stream.stalled) {
    stream.stalled = true;
    log(`${stream.kind} stall: no acks for ${Math.round(silentFor)} ms, ${inFlight} frames in flight`);
    // A stall right after a delay change means this receiver can't handle the extension: stop using it.
    if (
      stream === video &&
      delayExtensionOk &&
      stream.delayChangeFrameId >= 0 &&
      lastChangeAt >= stream.lastAckProgressAt - 1500
    ) {
      delayExtensionOk = false;
      log("receiver stopped acking after a playout delay change; disabling live delay changes");
      // Every unacked frame that carried the extension needs its first packet again, without it.
      for (const s of streams) {
        for (let id = s.lastAckedFrameId + 1; id < s.nextFrameId; id++) {
          const f = s.history.get(id);
          if (f?.delayMs > 0) resend(s, f, 0, now);
        }
      }
    }
  }
  // Resend the next few frames the receiver is waiting for, in full. If that hasn't helped for a while, the receiver
  // has the frames but isn't playing them out; resending more only adds traffic.
  if (silentFor > 10000) {
    if (!stream.gaveUp) {
      log(`${stream.kind}: receiver still not acking after resends; waiting for it without resending`);
      // The device isn't playing the sound, so don't keep the Mac silent too.
      if (stream === audio) encoder.playOnMac();
    }
    stream.gaveUp = true;
    return;
  }
  for (let id = stream.lastAckedFrameId + 1; id <= stream.lastAckedFrameId + 5 && id < stream.nextFrameId; id++) {
    const f = stream.history.get(id);
    if (f) for (let p = 0; p < f.count; p++) resend(stream, f, p, now);
  }
}

/** This second's numbers for a stream (and reset them). */
function takeStats(stream) {
  const { stats } = stream;
  stream.stats = newStats();
  const acks = stats.ackMs.sort((a, b) => a - b);
  const lost = stats.lostKeys.size;
  return {
    ...stats,
    lost,
    lossRate: stats.packets ? lost / stats.packets : 0,
    acks: acks.length,
    p95: acks.length ? acks[Math.min(acks.length - 1, Math.floor(acks.length * 0.95))] : 0,
  };
}

function monitor() {
  const now = performance.now();
  const v = takeStats(video);
  const a = audio && takeStats(audio);
  log(
    `stats: video ${v.frames} fps, ${Math.round((v.bytes * 8) / 1000)} kbps, sent ${v.packets} pkts, ` +
      `${v.lost} lost (${(v.lossRate * 100).toFixed(1)}%), ${v.resent} resent, ` +
      `acked to #${video.lastAckedFrameId} of #${video.nextFrameId - 1}, ack p95 ${Math.round(v.p95)} ms` +
      (a
        ? ` | audio ${a.frames} frames, ${Math.round((a.bytes * 8) / 1000)} kbps, ${a.lost} lost, ${a.resent} resent, ` +
          `acked to #${audio.lastAckedFrameId} of #${audio.nextFrameId - 1}, ${a.feedback} feedback`
        : "") +
      ` | delay ${targetDelayMs} ms${NATIVE ? `, bitrate ${Math.round(bitrate / 1000)} kbps` : ""}`,
  );

  for (const s of streams) checkStall(s, now);
  if (audio?.stalled && !video.stalled && now - audio.lastAckProgressAt > 3000) {
    restartStreams("device stopped taking audio");
  }
  // Wi-Fi drops a few packets now and then whatever the bitrate; resends repair them well within the playout delay,
  // so that kind of loss changes nothing. Back off only when repairs don't keep up: slow acks (frames close to
  // late) call for a longer delay, and heavy loss or slow acks for a lower bitrate.
  const lossy = v.lost >= 3 && v.lossRate > 0.02;
  const slowAcks = v.acks > 0 && v.p95 > targetDelayMs * 0.6;
  const heavyLoss = lossy && ((v.lost >= 10 && v.lossRate > 0.1) || v.p95 > targetDelayMs * 0.5);
  const why = `${v.lost} lost packets (${(v.lossRate * 100).toFixed(1)}%), ack p95 ${Math.round(v.p95)} ms`;
  const bitrateState = video.stalled || heavyLoss || slowAcks ? "struggling" : lossy ? "hold" : "clean";
  adaptBitrate(bitrateState, v.bytes * 8, now, video.stalled ? "stalled" : why);
  if (AUTO && delayExtensionOk && !video.stalled && v.acks > 0) adaptDelay(slowAcks, v.p95, now, why);
}

/** Native encoder only (ffmpeg can't change bitrate mid-stream): fewer bytes per frame when the network can't keep up.
 *  `state`: "struggling" lowers it, "hold" (lost packets that were repaired in time) waits, "clean" may raise it. */
function adaptBitrate(state, sentBps, now, why) {
  if (!NATIVE) return;
  if (state !== "clean") {
    bitrateCleanSince = now;
    if (state === "struggling" && now - bitrateChangedAt >= 2000) setBitrate(bitrate * 0.7, why);
    return;
  }
  if (!bitrateCleanSince) bitrateCleanSince = now;
  // Only step up when the stream actually used most of its budget: a still screen proves nothing about the network.
  if (now - bitrateCleanSince >= 5000 && now - bitrateChangedAt >= 5000 && sentBps >= bitrate / 2) {
    setBitrate(bitrate * 1.15, "clean network");
  }
}

function adaptDelay(struggling, p95, now, why) {
  if (struggling) {
    cleanSince = now;
    if (now - lastChangeAt < 2000) return;
    setTargetDelay(Math.max(targetDelayMs * 1.5, p95 * 2 + 40), why);
    return;
  }
  if (!cleanSince) cleanSince = now;
  if (now - cleanSince >= AUTO_CLEAN_MS && now - lastChangeAt >= 2000 && p95 < targetDelayMs * 0.3) {
    setTargetDelay(Math.max(targetDelayMs * 0.8, p95 * 2 + 40), `clean for ${Math.round((now - cleanSince) / 1000)} s`);
    cleanSince = now; // require another calm period before the next step down
  }
}

/** Map an 8-bit frame id from the receiver to the most recent full frame id with those bits. */
const expandFrameId = (stream, low8) => stream.nextFrameId - 1 - ((stream.nextFrameId - 1 - low8) & 0xff);

function onCastFeedback(stream, pkt) {
  const acked = expandFrameId(stream, pkt[16]);
  const now = performance.now();
  stream.stats.feedback++;
  if (acked > stream.lastAckedFrameId) {
    for (let id = stream.lastAckedFrameId + 1; id <= acked; id++) {
      const f = stream.history.get(id);
      if (f) stream.stats.ackMs.push(now - f.sentAt);
    }
    stream.lastAckedFrameId = acked;
    stream.lastAckProgressAt = now;
  }
  const losses = pkt[17];
  for (let i = 0; i < losses && 20 + i * 4 + 4 <= pkt.length; i++) {
    const at = 20 + i * 4;
    const frame = stream.history.get(expandFrameId(stream, pkt[at]));
    if (!frame) continue;
    const packetId = pkt.readUInt16BE(at + 1);
    const mask = pkt[at + 3];
    const ids = [];
    if (packetId === 0xffff) for (let p = 0; p < frame.count; p++) ids.push(p);
    else {
      ids.push(packetId);
      for (let b = 0; b < 8; b++) if (mask & (1 << b)) ids.push(packetId + 1 + b);
    }
    for (const id of ids) {
      stream.stats.lostKeys.add(`${frame.id}:${id}`);
      resend(stream, frame, id, now);
    }
  }
}

function onRtcp(msg) {
  let off = 0;
  while (off + 4 <= msg.length) {
    const fmt = msg[off] & 0x1f;
    const pt = msg[off + 1];
    const len = (msg.readUInt16BE(off + 2) + 1) * 4;
    const pkt = msg.subarray(off, off + len);
    off += len;
    if (pt !== 206 || pkt.length < 12) continue;
    // Payload-specific feedback names the stream it's about (media source SSRC).
    const mediaSsrc = pkt.readUInt32BE(8);
    const stream = streams.find((s) => s.ssrc === mediaSsrc);
    if (!stream) continue;
    // Cast feedback: PSFB (206), FMT 15, identifier "CAST": ack checkpoint + list of lost packets.
    if (fmt === 15 && pkt.length >= 20 && pkt.toString("ascii", 12, 16) === "CAST") onCastFeedback(stream, pkt);
    else if (fmt === 1 && stream === video) {
      log("receiver asked for a key frame");
      encoder.requestKeyFrame();
    }
  }
}

function sendSenderReport(stream) {
  const now = performance.now();
  const { sec, frac } = ntpAt(now);
  const sr = Buffer.alloc(28);
  sr[0] = 0x80;
  sr[1] = 200; // SR
  sr.writeUInt16BE(6, 2); // length in 32-bit words minus one
  sr.writeUInt32BE(stream.ssrc, 4);
  sr.writeUInt32BE(sec, 8);
  sr.writeUInt32BE(frac, 12);
  sr.writeUInt32BE(rtpAt(stream, now), 16);
  sr.writeUInt32BE(stream.packetsSent >>> 0, 20);
  sr.writeUInt32BE(stream.octetsSent >>> 0, 24);
  udp.send(sr, udpPort, cfg.host);
}

// --- Encoder output parsing ----------------------------------------------------------------------
/** Collects stream chunks and hands out byte ranges, joining chunks only when a read spans several of them. */
function byteQueue() {
  const chunks = [];
  let length = 0;
  const join = (n) => {
    if (chunks[0].length >= n) return;
    let count = 0;
    let size = 0;
    while (size < n) size += chunks[count++].length;
    chunks.splice(0, count, Buffer.concat(chunks.slice(0, count), size));
  };
  return {
    get length() {
      return length;
    },
    push(chunk) {
      chunks.push(chunk);
      length += chunk.length;
    },
    /** The first n bytes, left in the queue (n must be <= length). */
    peek(n) {
      if (n === 0) return Buffer.alloc(0);
      join(n);
      return chunks[0].subarray(0, n);
    },
    /** Remove and return the first n bytes (n must be <= length). */
    take(n) {
      const out = this.peek(n);
      if (n === 0) return out;
      chunks[0] = chunks[0].subarray(n);
      if (!chunks[0].length) chunks.shift();
      length -= n;
      return out;
    },
  };
}

/**
 * Frames from the native helper (see swift/Sources/ScreenCapture/FrameWriter.swift): a 24-byte header
 * (kind, flags, length, capture time, helper's clock now) and the payload. Capture times are on the helper's
 * clock; the offset to ours is the smallest (now - helper now) seen, i.e. measured on the fastest delivery, so
 * pipe and event-loop delays don't jitter the timestamps.
 */
function nativeFrameReader(onFrame) {
  const bytes = byteQueue();
  let offset = Infinity;
  return (chunk) => {
    bytes.push(chunk);
    while (bytes.length >= 24) {
      const header = bytes.peek(24);
      const size = header.readUInt32BE(4);
      if (bytes.length < 24 + size) break;
      const kind = header[0];
      const isKey = (header[1] & 1) === 1;
      offset = Math.min(offset, performance.now() - header.readDoubleBE(16));
      const captureMs = header.readDoubleBE(8) + offset;
      bytes.take(24);
      onFrame(kind, bytes.take(size), isKey, captureMs);
    }
  };
}

/**
 * Read H.264 from an FLV stream. Unlike raw Annex B, FLV gives each frame's length up front, so a
 * frame can be sent the moment it's encoded instead of when the next one starts (saves a frame).
 * Frames are converted to Annex B, with SPS/PPS in front of every key frame.
 */
function flvH264Reader(onFrame) {
  const bytes = byteQueue();
  let headerDone = false;
  let lengthSize = 4;
  let paramSets = Buffer.alloc(0);
  const START = Buffer.from([0, 0, 0, 1]);

  const onVideoTag = (data) => {
    if ((data[0] & 0x0f) !== 7) return; // not AVC
    const isKey = data[0] >> 4 === 1;
    if (data[1] === 0) {
      // AVCDecoderConfigurationRecord
      lengthSize = (data[5 + 4] & 3) + 1;
      const sets = [];
      let i = 5 + 5;
      for (const count of ["sps", "pps"]) {
        const n = count === "sps" ? data[i++] & 0x1f : data[i++];
        for (let k = 0; k < n; k++) {
          const len = data.readUInt16BE(i);
          sets.push(START, data.subarray(i + 2, i + 2 + len));
          i += 2 + len;
        }
      }
      paramSets = Buffer.concat(sets);
      return;
    }
    if (data[1] !== 1) return;
    const nalus = [];
    for (let i = 5; i + lengthSize <= data.length;) {
      const len = data.readUIntBE(i, lengthSize);
      nalus.push(START, data.subarray(i + lengthSize, i + lengthSize + len));
      i += lengthSize + len;
    }
    onFrame(Buffer.concat(isKey ? [paramSets, ...nalus] : nalus), isKey);
  };

  return (chunk) => {
    bytes.push(chunk);
    if (!headerDone) {
      if (bytes.length < 9) return;
      const skip = bytes.peek(9).readUInt32BE(5) + 4; // FLV header + PreviousTagSize0
      if (bytes.length < skip) return;
      bytes.take(skip);
      headerDone = true;
    }
    while (bytes.length >= 11) {
      const size = bytes.peek(11).readUIntBE(1, 3);
      if (bytes.length < 11 + size + 4) break;
      const tag = bytes.take(11 + size + 4);
      if (tag[0] === 9) onVideoTag(tag.subarray(11, 11 + size));
    }
  };
}

/** Split an IVF (VP8) stream into frames. */
function ivfSplitter(onFrame) {
  const bytes = byteQueue();
  let headerDone = false;
  return (chunk) => {
    bytes.push(chunk);
    if (!headerDone) {
      if (bytes.length < 32) return;
      bytes.take(bytes.peek(8).readUInt16LE(6)); // header length
      headerDone = true;
    }
    while (bytes.length >= 12) {
      const size = bytes.peek(4).readUInt32LE(0);
      if (bytes.length < 12 + size) break;
      const frame = bytes.take(12 + size).subarray(12);
      onFrame(frame, (frame[0] & 1) === 0); // VP8: bit 0 of the frame tag is 0 for key frames
    }
  };
}

// --- Encoders ------------------------------------------------------------------------------------
// Each sets `encoder` to { requestKeyFrame(), setBitrate(bps), kill() }.

function startEncoder() {
  frameWatchdog = setTimeout(() => {
    stage = NATIVE ? "encoder" : "capture";
    fail(new Error("no screen frames"));
  }, 20000);
  if (NATIVE) startNativeEncoder();
  else startFfmpegEncoder(cfg.codec);
}

/** The ScreenCaptureKit + VideoToolbox helper: frames on fd 3, commands as JSON lines on stdin. */
function startNativeEncoder() {
  const config = {
    fps,
    maxWidth,
    maxHeight,
    bitrate,
    audio: !!audio,
    audioBitrate: AUDIO_BITRATE,
  };
  log(
    `encoder: native up to ${fps} fps, ${maxWidth}x${maxHeight}, ${Math.round(bitrate / 1000)} kbps` +
      `${audio ? ", with audio" : ""}, target delay ${targetDelayMs} ms${AUTO ? " (auto)" : ""}`,
  );
  const proc = spawn(cfg.helper, ["stream", JSON.stringify(config)], { stdio: ["pipe", "ignore", "pipe", "pipe"] });
  const command = (obj) => proc.stdin.writable && proc.stdin.write(`${JSON.stringify(obj)}\n`);
  proc.stdin.on("error", () => {}); // helper gone; its exit is handled below
  proc.on("error", (e) => {
    stage = "encoder";
    fail(e);
  });
  encoder = {
    requestKeyFrame: () => command({ keyFrame: true }),
    setBitrate: (bps) => command({ bitrate: bps }),
    playOnMac: () => command({ macSpeakers: true }),
    // Closing stdin lets the helper exit cleanly; kill it if it doesn't.
    kill: () => {
      proc.stdin.end();
      setTimeout(() => proc.kill("SIGKILL"), 250);
    },
  };

  let lastError = "";
  let partial = "";
  proc.stderr.on("data", (chunk) => {
    const lines = (partial + chunk).split("\n");
    partial = lines.pop();
    for (const line of lines.filter(Boolean)) {
      lastError = line;
      log(`capture: ${line}`);
    }
  });
  proc.stdio[3].on(
    "data",
    nativeFrameReader((kind, payload, isKey, captureMs) => {
      if (kind === 0) sendFrame(video, payload, isKey, captureMs);
      else if (kind === 1 && audio)
        sendFrame(audio, payload, true, captureMs); // every audio frame stands alone
      else if (kind === 2) onMacVolume(JSON.parse(payload.toString("utf8")));
    }),
  );
  proc.on("exit", (code, signal) => {
    if (stopping) return;
    log(`capture helper exited: code=${code} signal=${signal}`);
    if (streaming) return shutdown(0, "capture stopped");
    stage = code === 3 ? "permission" : "encoder"; // the helper exits with 3 when screen recording is denied
    // The last stderr line may be routine output ("capturing ..."), so always say how the helper ended.
    const ended = signal ? `killed by ${signal}` : `exited with code ${code}`;
    fail(new Error(lastError ? `${lastError} (helper ${ended})` : `capture helper ${ended}`));
  });
}

function ffmpegEncoderArgs(codec, hardware) {
  const kbps = Math.round(bitrate / 1000);
  // ffmpeg can't make a key frame on request, so keep them frequent: after loss, the picture waits for the next one.
  const gop = String(fps * 2);
  if (codec === "vp8") {
    return [
      "-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8",
      "-b:v", `${kbps}k`, "-maxrate", `${kbps}k`, "-bufsize", `${Math.round(kbps / 2)}k`,
      "-g", gop, "-auto-alt-ref", "0", "-lag-in-frames", "0", "-error-resilient", "1",
      "-f", "ivf", "-flush_packets", "1", "pipe:1",
    ]; // prettier-ignore
  }
  const encoder = hardware
    ? // VideoToolbox: hardware encoder, no B-frames (each frame references only the previous one)
      ["-c:v", "h264_videotoolbox", "-realtime", "1", "-prio_speed", "1", "-profile:v", "main", "-bf", "0", "-b:v", `${kbps}k`]
    : ["-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-profile:v", "baseline",
       "-b:v", `${kbps}k`, "-maxrate", `${kbps}k`, "-bufsize", `${Math.round(kbps / 2)}k`]; // prettier-ignore
  return [...encoder, "-g", gop, "-f", "flv", "-flvflags", "no_duration_filesize", "-flush_packets", "1", "pipe:1"];
}

/** ffmpeg (fallback). On macOS H.264 uses the hardware encoder first and falls back to x264 if it fails. */
function startFfmpegEncoder(codec, hardware = codec === "h264" && process.platform === "darwin", retry = false) {
  // Hardware path: scale on the GPU (scale_vt) instead of shrinking the Retina-size capture on the CPU.
  const filters = hardware ? ["-init_hw_device", "videotoolbox=vt", "-filter_hw_device", "vt"] : [];
  // Fit inside the receiver's limits, keeping the aspect ratio, never upscaling, with even sides (the same rule as
  // streamSize in swift/Sources/ScreenCapture/Streamer.swift).
  const size = `w=trunc(min(${maxWidth}\\,min(iw\\,iw*${maxHeight}/ih))/2)*2:h=trunc(min(${maxHeight}\\,min(ih\\,ih*${maxWidth}/iw))/2)*2`;
  const scale = hardware ? `hwupload,scale_vt=${size}` : `scale=${size}:flags=fast_bilinear,format=yuv420p`;
  const args = [
    "-hide_banner", "-nostats", ...filters,
    "-fflags", "nobuffer", "-flags", "low_delay", "-probesize", "32", "-analyzeduration", "0",
    ...cfg.captureArgs,
    "-vf", `fps=${fps},${scale}`, "-r", String(fps),
    ...ffmpegEncoderArgs(codec, hardware),
  ]; // prettier-ignore
  log(
    `encoder: ffmpeg ${codec} ${hardware ? "hardware" : "software"} ${fps} fps, target delay ${targetDelayMs} ms${AUTO ? " (auto)" : ""}`,
  );
  const logFd = fs.openSync(cfg.ffmpegLog, retry ? "a" : "w");
  const proc = spawn(cfg.ffmpeg, args, { stdio: ["ignore", "pipe", logFd] });
  encoder = { requestKeyFrame() {}, setBitrate() {}, playOnMac() {}, kill: () => proc.kill("SIGKILL") };
  let gotFrame = false;

  const fallBack = (why) => {
    if (!hardware || gotFrame || stopping) return false;
    log(`hardware encoder unavailable (${why}), using software`);
    clearTimeout(hwTimer);
    proc.removeAllListeners("exit");
    proc.kill("SIGKILL");
    startFfmpegEncoder(codec, false, true);
    return true;
  };
  const hwTimer = hardware ? setTimeout(() => fallBack("no frames after 5 s"), 5000) : undefined;

  const read = (codec === "vp8" ? ivfSplitter : flvH264Reader)((frame, isKey) => {
    gotFrame = true;
    clearTimeout(hwTimer);
    sendFrame(video, frame, isKey, performance.now());
  });
  proc.stdout.on("data", read);
  proc.on("exit", (code, signal) => {
    clearTimeout(hwTimer);
    fs.appendFileSync(cfg.ffmpegLog, `\n[ffmpeg exited: code=${code} signal=${signal}]\n`);
    if (fallBack(`exited with code ${code}`)) return;
    stage = "capture";
    if (!streaming) fail(new Error("ffmpeg exited before producing frames"));
    else shutdown(0, "ffmpeg exited");
  });
}

// --- Negotiation ---------------------------------------------------------------------------------
const parseRate = (rate) => {
  const [num, den = "1"] = String(rate ?? "").split("/");
  const value = Number(num) / Number(den);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

/** Lower frame rate, size and bitrate to what the receiver says it can take (ANSWER constraints). */
function applyConstraints(constraints) {
  const limits = constraints?.video;
  if (!limits) return;
  const dims = limits.maxDimensions ?? {};
  const rate = parseRate(dims.frameRate);
  if (rate) fps = Math.max(1, Math.min(fps, Math.floor(rate)));
  if (dims.width > 0) maxWidth = Math.min(maxWidth, dims.width);
  if (dims.height > 0) maxHeight = Math.min(maxHeight, dims.height & ~1);
  if (limits.maxBitRate > 0) maxBitrate = Math.min(maxBitrate, limits.maxBitRate);
  bitrate = Math.min(bitrate, maxBitrate);
  minBitrate = Math.min(minBitrate, maxBitrate);
  // The decoder's throughput: size and frame rate may each be fine alone but not together. Like Chrome, give up
  // frame rate first (down to 30 fps), then size.
  const pixelRate = limits.maxPixelsPerSecond;
  if (pixelRate > 0 && maxWidth * maxHeight * fps > pixelRate) {
    fps = Math.max(1, Math.min(fps, Math.max(30, Math.floor(pixelRate / (maxWidth * maxHeight)))));
    const scale = Math.min(1, Math.sqrt(pixelRate / (maxWidth * maxHeight * fps)));
    maxWidth = Math.max(2, Math.floor(maxWidth * scale) & ~1);
    maxHeight = Math.max(2, Math.floor(maxHeight * scale) & ~1);
  }
  const maxDelay = Math.min(limits.maxDelay ?? Infinity, constraints.audio?.maxDelay ?? Infinity);
  if (maxDelay > 0 && maxDelay < Infinity) {
    autoMaxMs = Math.max(AUTO_MIN_MS, Math.min(autoMaxMs, maxDelay));
  }
  log(`receiver limits: ${JSON.stringify(limits)} -> ${maxWidth}x${maxHeight} @ ${fps} fps, ${maxBitrate} bps max`);
}

/**
 * The device's Cast volume follows the Mac's output volume and mute (reported by the helper whenever they change),
 * like an AirPlay speaker: it scales whatever the device plays, on top of the TV's own volume. For an output with
 * no volume control the device keeps its own level, unless that's 0 (which plays nothing). Requests go out one at a
 * time, and a level that's already outdated is skipped (dragging the volume slider).
 */
const deviceVolume = { level: undefined, muted: undefined };
let volumeChain = Promise.resolve();
let volumeSeq = 0;

function onMacVolume(event) {
  const seq = ++volumeSeq;
  volumeChain = volumeChain
    .then(() => (stopping || seq !== volumeSeq ? undefined : applyMacVolume(event)))
    .catch((e) => log(`volume: ${e.message}`));
}

async function applyMacVolume({ volume, muted }) {
  if (deviceVolume.level === undefined) {
    const status = await client.getStatus();
    deviceVolume.level = status.volume?.level ?? 1;
    deviceVolume.muted = !!status.volume?.muted;
  }
  const level = volume ?? (deviceVolume.level > 0 ? deviceVolume.level : 1);
  if (Math.abs(level - deviceVolume.level) > 0.001) {
    await client.request("receiver-0", NS.receiver, { type: "SET_VOLUME", volume: { level } });
    deviceVolume.level = level;
    log(`volume: device at ${Math.round(level * 100)}%`);
  }
  if (muted !== deviceVolume.muted) {
    await client.request("receiver-0", NS.receiver, { type: "SET_VOLUME", volume: { muted } });
    deviceVolume.muted = muted;
    log(`volume: device ${muted ? "muted" : "unmuted"}`);
  }
}

function streamOffer(stream, extra) {
  return {
    rtpProfile: "cast",
    rtpPayloadType: stream.payloadType,
    ssrc: stream.ssrc,
    timeBase: `1/${stream.clockRate}`,
    targetDelay: targetDelayMs,
    aesKey: stream.aesKey.toString("hex"),
    aesIvMask: stream.aesIvMask.toString("hex"),
    receiverRtcpEventLog: false,
    rtpExtensions: ["adaptive_playout_delay"],
    ...extra,
  };
}

/** OFFER the streams and apply the ANSWER. Called again to restart them (see restartStreams). */
async function negotiate() {
  const videoOffer = streamOffer(video, {
    type: "video_source",
    maxFrameRate: `${fps * 1000}/1000`,
    maxBitRate: maxBitrate,
    resolutions: [{ width: maxWidth, height: maxHeight }],
  });
  // The native encoder makes H.264 only; ffmpeg can also make VP8 for receivers that prefer it.
  const offered = [{ index: 0, codecName: "h264", ...videoOffer }];
  if (!NATIVE) offered.push({ index: 1, codecName: "vp8", ...videoOffer });
  if (audio) {
    offered.push({
      index: 2,
      codecName: "opus",
      ...streamOffer(audio, { type: "audio_source", bitRate: AUDIO_BITRATE, sampleRate: 48_000, channels: 2 }),
    });
  }
  const seqNum = crypto.randomInt(1, 1e9);
  const reply = client.waitFor(
    (m) => m.namespace === NS.webrtc && m.data.type === "ANSWER" && m.data.seqNum === seqNum,
    "the stream offer",
    15000,
  );
  client.send(session.transportId, NS.webrtc, {
    type: "OFFER",
    seqNum,
    offer: { castMode: "mirroring", receiverGetStatus: true, supportedStreams: offered },
  });
  const answer = await reply;
  if (answer.result !== "ok" || !answer.answer) {
    throw new Error(`Device rejected the stream: ${JSON.stringify(answer.error ?? answer.result)}`);
  }
  const accepted = offered.filter((s) => answer.answer.sendIndexes?.includes(s.index));
  const chosen = accepted.find((s) => s.type === "video_source");
  if (!chosen) throw new Error("Device accepted no video stream");
  if (!accepted.some((s) => s.type === "audio_source")) {
    // Declined after a relaunch: the helper is still silencing the Mac for a stream that's now gone.
    if (audio && encoder) encoder.playOnMac();
    audio = null;
    streams = [video];
  }
  udpPort = answer.answer.udpPort;
  cfg.codec = chosen.codecName;
  log(`answer: codec=${chosen.codecName}${audio ? "+opus" : ""} udpPort=${udpPort}`);
  applyConstraints(answer.answer.constraints);
}

/**
 * Some receivers (seen on a Mi Box) randomly never start playing audio: they play the first target delay's worth,
 * then hold ~120 more frames unacked while video plays on. It happens only at the start of a stream, in about half of
 * starts, whatever the sender does (timestamps, packet length, start order and delay all tested). Offering the
 * streams again doesn't help; a fresh receiver app sometimes does. So relaunch it and offer again (the picture blanks
 * for a few seconds), a limited number of times.
 */
const MAX_RESTARTS = 2;
let restarts = 0;
let restarting = false;
async function restartStreams(why) {
  if (restarting || restarts >= MAX_RESTARTS) return;
  restarting = true;
  restarts++;
  log(`restarting the receiver (${why}), attempt ${restarts} of ${MAX_RESTARTS}`);
  queue.length = 0;
  for (const s of streams) Object.assign(s, createRtpStream(s.kind, s.payloadType, s.clockRate));
  waitForKeyFrame = true;
  try {
    client.send("receiver-0", NS.receiver, { type: "STOP", sessionId: session.sessionId, requestId: 5e5 + restarts });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (stopping) return;
    // Tell the extension a launch is in flight, so Stop Casting waits for us to stop the session it opens.
    relaunchUntil = Date.now() + LAUNCH_TIMEOUT_MS;
    setStatus({ state: "streaming", codec: cfg.codec, castSessionId: session.sessionId, targetDelayMs });
    launching = client.launch(MIRRORING_RECEIVER);
    const launched = await launching;
    if (stopping) return; // shutdown stops it
    session = launched;
    relaunchUntil = 0;
    setStatus({ state: "streaming", codec: cfg.codec, castSessionId: session.sessionId, targetDelayMs });
    await negotiate();
    keyFrameRequestedAt = performance.now();
    encoder.requestKeyFrame();
  } catch (e) {
    fail(e);
  } finally {
    restarting = false;
    launching = null;
    if (!stopping) relaunchUntil = 0; // when stopping, the extension keeps waiting until we exit
  }
}

// --- Main ----------------------------------------------------------------------------------------
let udpPort = 0;

async function main() {
  client = new CastClient(log);
  await client.connect(cfg.host, cfg.port);
  client.onClose(() => shutdown(0, "cast connection closed"));

  stage = "launch";
  session = await client.launch(MIRRORING_RECEIVER);
  client.onMessage((m) => {
    if (m.namespace === NS.receiver && m.data.type === "RECEIVER_STATUS") {
      const apps = m.data.status?.applications ?? [];
      if (!restarting && !apps.some((a) => a.sessionId === session.sessionId))
        shutdown(0, "mirroring app closed on the device");
    }
    if (!restarting && m.source === session.transportId && m.namespace === NS.connection && m.data.type === "CLOSE") {
      shutdown(0, "receiver closed the connection");
    }
  });

  stage = "offer";
  await negotiate();

  stage = "stream";
  udp = dgram.createSocket("udp4");
  // Only the negotiated receiver may send feedback; anything else on the LAN is ignored.
  udp.on("message", (msg, rinfo) => {
    if (rinfo.address === cfg.host) onRtcp(msg);
  });
  udp.on("error", (e) => log(`udp error: ${e.message}`));
  await new Promise((resolve) => udp.bind(0, cfg.bindIp, resolve));
  udp.setSendBufferSize(1 << 20);
  startPacer();
  const sendReports = () => streams.forEach(sendSenderReport);
  sendReports();
  srTimer = setInterval(sendReports, 500);
  tuner = setInterval(monitor, 1000);
  startEncoder();
}

main().catch(fail);
