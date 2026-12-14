import AVFoundation
import CoreMedia

/// Encodes captured system audio to Opus packets (AudioToolbox's built-in encoder), each stamped with its capture time.
final class AudioEncoder {
  private static let sampleRate = 48_000.0

  private let opus: AVAudioFormat
  private let bitrate: Int
  private let onPacket: (Data, CMTime) -> Void
  private var converter: AVAudioConverter?
  private var packet: AVAudioCompressedBuffer?
  private var pending: [AVAudioPCMBuffer] = []
  /// Capture time of the first sample fed to the encoder since the last reset; packet times count up from here.
  private var anchor = CMTime.invalid
  private var samplesIn: Int64 = 0
  private var packetsOut: Int64 = 0
  private var samplesPerPacket: Int64 = 960

  init(bitrate: Int, onPacket: @escaping (Data, CMTime) -> Void) throws {
    guard
      let opus = AVAudioFormat(settings: [
        AVFormatIDKey: kAudioFormatOpus, AVSampleRateKey: Self.sampleRate, AVNumberOfChannelsKey: 2,
      ])
    else { throw CaptureError.audio("Opus encoding is not available") }
    self.opus = opus
    self.bitrate = bitrate
    self.onPacket = onPacket
  }

  /// Returns whether the sample had any sound in it.
  @discardableResult
  func encode(_ sample: CMSampleBuffer) -> Bool {
    guard let pcm = Self.pcmBuffer(sample) else { return false }
    defer { drain() }
    let time = CMSampleBufferGetPresentationTimeStamp(sample)
    if converter == nil || converter?.inputFormat != pcm.format {
      guard let next = AVAudioConverter(from: pcm.format, to: opus) else {
        logError("audio: can't encode \(pcm.format) to Opus")
        return false
      }
      next.bitRate = bitrate
      packet = AVAudioCompressedBuffer(
        format: opus, packetCapacity: 1, maximumPacketSize: max(next.maximumOutputPacketSize, 1500))
      let frames = Int64(next.outputFormat.streamDescription.pointee.mFramesPerPacket)
      if frames > 0 { samplesPerPacket = frames }
      converter = next
      restart(at: time)
    }
    // Audio pauses when nothing is playing. After a gap, restart the timeline so packet times stay accurate.
    let expected = anchor + CMTime(value: samplesIn, timescale: CMTimeScale(Self.sampleRate))
    if abs((time - expected).seconds) > 0.05 { restart(at: time) }

    pending.append(pcm)
    samplesIn += Int64(pcm.frameLength)
    return Self.hasSound(pcm)
  }

  private static func hasSound(_ pcm: AVAudioPCMBuffer) -> Bool {
    guard let channels = pcm.floatChannelData else { return false }
    let count = Int(pcm.frameLength) * (pcm.format.isInterleaved ? Int(pcm.format.channelCount) : 1)
    let buffers = pcm.format.isInterleaved ? 1 : Int(pcm.format.channelCount)
    return (0..<buffers).contains { c in (0..<count).contains { abs(channels[c][$0]) > 0.0001 } }
  }

  private func restart(at time: CMTime) {
    converter?.reset()
    pending.removeAll()
    anchor = time
    samplesIn = 0
    packetsOut = 0
  }

  private func drain() {
    guard let converter, let out = packet else { return }
    while true {
      var error: NSError?
      let status = converter.convert(to: out, error: &error) { [weak self] _, inputStatus in
        guard let self, !self.pending.isEmpty else {
          inputStatus.pointee = .noDataNow
          return nil
        }
        inputStatus.pointee = .haveData
        return self.pending.removeFirst()
      }
      guard status == .haveData, out.packetCount > 0 else {
        if let error { logError("audio: \(error.localizedDescription)") }
        return
      }
      let size = Int(out.packetDescriptions?[0].mDataByteSize ?? out.byteLength)
      let time = anchor + CMTime(value: packetsOut * samplesPerPacket, timescale: CMTimeScale(Self.sampleRate))
      packetsOut += 1
      onPacket(Data(bytes: out.data, count: size), time)
    }
  }

  /// Copies a ScreenCaptureKit audio sample into a PCM buffer (in whatever layout it arrives in).
  private static func pcmBuffer(_ sample: CMSampleBuffer) -> AVAudioPCMBuffer? {
    guard
      let description = CMSampleBufferGetFormatDescription(sample),
      let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(description),
      let format = AVAudioFormat(streamDescription: asbd)
    else { return nil }
    let frames = AVAudioFrameCount(CMSampleBufferGetNumSamples(sample))
    guard frames > 0, let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return nil }
    buffer.frameLength = frames
    let status = CMSampleBufferCopyPCMDataIntoAudioBufferList(
      sample, at: 0, frameCount: Int32(frames), into: buffer.mutableAudioBufferList)
    return status == noErr ? buffer : nil
  }
}
