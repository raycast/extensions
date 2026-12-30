import CoreMedia
import Foundation
import ScreenCaptureKit

struct StreamConfig: Decodable {
  let fps: Int
  /// Largest picture the receiver accepts; the display is scaled (on the GPU) to fit inside it.
  let maxWidth: Int
  let maxHeight: Int
  let bitrate: Int
  /// Also capture system audio and send it as Opus.
  let audio: Bool
  let audioBitrate: Int
}

enum CaptureError: LocalizedError {
  case permission
  case noDisplay
  case encoder(OSStatus)
  case audio(String)

  var errorDescription: String? {
    switch self {
    case .permission: "screen recording permission denied"
    case .noDisplay: "no display to capture"
    case .encoder(let status): "could not start the H.264 encoder (\(status))"
    case .audio(let message): message
    }
  }
}

/// ScreenCaptureKit capture of the main display, scaled to the stream size on the GPU and handed to VideoToolbox
/// without copies. Frames arrive only when the screen changes; while it's still, the last frame is re-sent a few
/// times a second so the receiver keeps acknowledging and a requested key frame can be produced at once.
///
/// Commands arrive on stdin, one JSON object per line: `{"keyFrame":true}`, `{"bitrate":6000000}` or
/// `{"macSpeakers":true}` (play the sound on the Mac again). When stdin closes (mirror.js exited), the process exits.
final class Streamer: NSObject, SCStreamOutput, SCStreamDelegate {
  private let config: StreamConfig
  private let videoQueue = DispatchQueue(label: "video", qos: .userInteractive)
  private let audioQueue = DispatchQueue(label: "audio", qos: .userInteractive)
  private let writer = FrameWriter()
  private var stream: SCStream?
  private var video: VideoEncoder?
  private var audio: AudioEncoder?
  private var refreshTimer: DispatchSourceTimer?
  private var volume: VolumeSync?
  private let speakers = SpeakerMute()
  private var speakersSilenced = false  // audioQueue only
  // Accessed on videoQueue only.
  private var lastImage: CVImageBuffer?
  private var lastEncodedAt = CMTime.zero
  private var lastPTS = CMTime.zero

  init(config: StreamConfig) {
    self.config = config
  }

  func run() async throws {
    signal(SIGPIPE, SIG_IGN)
    let content: SCShareableContent
    do {
      content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
    } catch {
      throw Self.isPermissionError(error) ? CaptureError.permission : error
    }
    guard let display = content.displays.first(where: { $0.displayID == CGMainDisplayID() }) ?? content.displays.first
    else { throw CaptureError.noDisplay }

    let (width, height) = streamSize(for: display)
    video = try VideoEncoder(width: width, height: height, fps: config.fps, bitrate: config.bitrate) {
      [writer] data, isKey, captured in
      writer.write(.video, key: isKey, payload: data, captured: captured)
    }

    let settings = SCStreamConfiguration()
    settings.width = width
    settings.height = height
    settings.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(config.fps))
    settings.pixelFormat = kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange // NV12: what the encoder takes natively
    settings.colorMatrix = CGDisplayStream.yCbCrMatrix_ITU_R_709_2
    settings.showsCursor = true
    settings.queueDepth = 6
    if config.audio {
      settings.capturesAudio = true
      settings.sampleRate = 48_000
      settings.channelCount = 2
      settings.excludesCurrentProcessAudio = true
      audio = try AudioEncoder(bitrate: config.audioBitrate) { [weak self, writer] data, captured in
        writer.write(.audio, key: true, payload: data, captured: captured)
        self?.audioFlowing()
      }
    }

    let stream = SCStream(
      filter: SCContentFilter(display: display, excludingWindows: []), configuration: settings, delegate: self)
    try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: videoQueue)
    if config.audio { try stream.addStreamOutput(self, type: .audio, sampleHandlerQueue: audioQueue) }
    do {
      try await stream.startCapture()
    } catch {
      throw Self.isPermissionError(error) ? CaptureError.permission : error
    }
    self.stream = stream
    logError("capturing \(width)x\(height) at up to \(config.fps) fps\(config.audio ? " with audio" : "")")

    startRefreshTimer()
    if config.audio {
      // Kind 2: volume events as JSON, for the device's Cast volume (see VolumeSync and assets/mirror.js).
      volume = VolumeSync { [writer] event in
        let payload = (try? JSONSerialization.data(withJSONObject: event)) ?? Data()
        writer.write(.volume, key: false, payload: payload, captured: hostTime())
      }
      volume?.start()
    }
    readCommands()
    while true { try await Task.sleep(nanoseconds: 3_600_000_000_000) }
  }

  /// The display's aspect ratio, fitted inside the receiver's maximum size (never upscaled), with even sides.
  /// (assets/mirror.js applies the same rule to ffmpeg's scale filter.)
  private func streamSize(for display: SCDisplay) -> (Int, Int) {
    let mode = CGDisplayCopyDisplayMode(display.displayID)
    let pixelWidth = Double(mode?.pixelWidth ?? display.width)
    let pixelHeight = Double(mode?.pixelHeight ?? display.height)
    let scale = min(1, Double(config.maxWidth) / pixelWidth, Double(config.maxHeight) / pixelHeight)
    let even = { (value: Double) in max(2, Int(value * scale) & ~1) }
    return (even(pixelWidth), even(pixelHeight))
  }

  // MARK: - Capture output

  func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
    guard sample.isValid else { return }
    switch type {
    case .screen:
      // Only "complete" frames carry a new picture; "idle" means nothing changed.
      guard
        let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false)
          as? [[SCStreamFrameInfo: Any]],
        let raw = attachments.first?[.status] as? Int, SCFrameStatus(rawValue: raw) == .complete,
        let image = CMSampleBufferGetImageBuffer(sample)
      else { return }
      encode(image, at: CMSampleBufferGetPresentationTimeStamp(sample))
    case .audio:
      if audio?.encode(sample) == true { speakers.capturedSound() }
    default:
      break
    }
  }

  func stream(_ stream: SCStream, didStopWithError error: Error) {
    logError("capture stopped: \(error.localizedDescription)")
    exit(Self.isPermissionError(error) ? 3 : 1) // 3: permission denied (see Exports.swift)
  }

  /// Audio (audioQueue): silence the Mac's speakers only once the sound is really being sent, so an encoder that never
  /// starts leaves the Mac playing.
  private func audioFlowing() {
    guard !speakersSilenced else { return }
    speakersSilenced = true
    speakers.start()
  }

  // MARK: - Video (videoQueue)

  private func encode(_ image: CVImageBuffer, at time: CMTime) {
    // Re-sent frames are stamped "now", so a captured frame delivered just after one can carry an earlier time.
    // Timestamps must only go forward, for the encoder and the receiver alike.
    let pts = time > lastPTS ? time : lastPTS + CMTime(value: 1, timescale: 1000)
    lastPTS = pts
    lastImage = image
    lastEncodedAt = hostTime()
    video?.encode(image, at: pts)
  }

  /// Re-send the last picture when the screen has been still for a while.
  private func startRefreshTimer() {
    let timer = DispatchSource.makeTimerSource(queue: videoQueue)
    timer.schedule(deadline: .now() + 0.25, repeating: 0.25)
    timer.setEventHandler { [weak self] in
      guard let self, let image = self.lastImage, (hostTime() - self.lastEncodedAt).seconds >= 0.25 else { return }
      self.encode(image, at: hostTime())
    }
    timer.resume()
    refreshTimer = timer
  }

  private func requestKeyFrame() {
    video?.requestKeyFrame()
    // A still screen produces no frames, so encode the last picture now instead of waiting for the refresh.
    if let image = lastImage, (hostTime() - lastEncodedAt).seconds > 1.5 / Double(config.fps) {
      encode(image, at: hostTime())
    }
  }

  // MARK: - Commands

  private struct Command: Decodable {
    var keyFrame: Bool?
    var bitrate: Int?
    var macSpeakers: Bool?
  }

  private func readCommands() {
    Thread.detachNewThread { [weak self] in
      while let line = readLine() {
        guard let command = try? JSONDecoder().decode(Command.self, from: Data(line.utf8)) else { continue }
        self?.videoQueue.async {
          if let bitrate = command.bitrate { self?.video?.setBitrate(bitrate) }
          if command.keyFrame == true { self?.requestKeyFrame() }
          if command.macSpeakers == true { self?.speakers.stop() }
        }
      }
      exit(0) // stdin closed: mirror.js is gone
    }
  }

  private static func isPermissionError(_ error: Error) -> Bool {
    let error = error as NSError
    return error.domain == SCStreamErrorDomain && error.code == SCStreamError.userDeclined.rawValue
  }
}
