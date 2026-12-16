import AVFoundation
import Foundation

final class AudioRecorder {
    private var engine: AVAudioEngine?
    private var converter: AVAudioConverter?
    private let queue = DispatchQueue(label: "com.abrarfahim.gcp-voice-overlay.audio", qos: .userInteractive)

    private var pendingSendBuffer = Data()
    private var fullRecordingPCM = Data()
    private var isRunning = false
    private var smoothedBars: [CGFloat] = Array(repeating: 0.12, count: OverlayViewModel.barCount)
    private var lastMeterDispatchTime: CFAbsoluteTime = 0

    // 100ms of 16kHz 16-bit mono PCM = 1600 samples * 2 bytes = 3200 bytes
    private let chunkByteSize = 3200
    // Cap in-memory fallback buffer at 20 minutes (~38.4 MB)
    private let maxFallbackBytes = 16000 * 2 * 60 * 20

    var onPCMChunk: ((Data) -> Void)?
    var onWaveformUpdate: (([CGFloat]) -> Void)?

    static func ensureMicrophonePermission(completion: @escaping (Bool) -> Void) {
        let status = AVCaptureDevice.authorizationStatus(for: .audio)
        switch status {
        case .authorized:
            completion(true)
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .audio) { granted in
                DispatchQueue.main.async {
                    completion(granted)
                }
            }
        case .denied, .restricted:
            completion(false)
        @unknown default:
            completion(false)
        }
    }

    func start() throws {
        stop()

        let audioEngine = AVAudioEngine()
        let inputNode = audioEngine.inputNode
        let hwFormat = inputNode.outputFormat(forBus: 0)

        guard hwFormat.sampleRate > 0, hwFormat.channelCount > 0 else {
            throw NSError(
                domain: "AudioRecorder",
                code: -1,
                userInfo: [NSLocalizedDescriptionKey: "No active microphone input device found."]
            )
        }

        guard let targetFormat = AVAudioFormat(
            commonFormat: .pcmFormatInt16,
            sampleRate: 16000,
            channels: 1,
            interleaved: true
        ) else {
            throw NSError(
                domain: "AudioRecorder",
                code: -2,
                userInfo: [NSLocalizedDescriptionKey: "Failed to create 16kHz PCM audio format."]
            )
        }

        guard let audioConverter = AVAudioConverter(from: hwFormat, to: targetFormat) else {
            throw NSError(
                domain: "AudioRecorder",
                code: -3,
                userInfo: [NSLocalizedDescriptionKey: "Failed to initialize audio sample-rate converter."]
            )
        }

        queue.sync {
            pendingSendBuffer.removeAll(keepingCapacity: true)
            fullRecordingPCM.removeAll(keepingCapacity: true)
            smoothedBars = Array(repeating: 0.12, count: OverlayViewModel.barCount)
            isRunning = true
        }

        self.converter = audioConverter
        self.engine = audioEngine

        inputNode.installTap(onBus: 0, bufferSize: 1024, format: hwFormat) { [weak self] buffer, _ in
            self?.processInputBuffer(buffer, converter: audioConverter, targetFormat: targetFormat)
        }

        audioEngine.prepare()
        try audioEngine.start()
    }

    @discardableResult
    func stop() -> Data {
        if let engine = self.engine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
        }
        self.engine = nil
        self.converter = nil

        var finalPCM = Data()
        var tailChunk: Data?

        queue.sync {
            isRunning = false
            if !pendingSendBuffer.isEmpty {
                tailChunk = pendingSendBuffer
                pendingSendBuffer.removeAll()
            }
            finalPCM = fullRecordingPCM
        }

        if let tail = tailChunk, !tail.isEmpty {
            onPCMChunk?(tail)
        }

        return finalPCM
    }

    private func processInputBuffer(
        _ buffer: AVAudioPCMBuffer,
        converter: AVAudioConverter,
        targetFormat: AVAudioFormat
    ) {
        let ratio = targetFormat.sampleRate / buffer.format.sampleRate
        let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio + 64)
        guard let convertedBuffer = AVAudioPCMBuffer(pcmFormat: targetFormat, frameCapacity: max(capacity, 256)) else {
            return
        }

        var error: NSError?
        var didSupplyInput = false
        let status = converter.convert(to: convertedBuffer, error: &error) { _, outStatus in
            if didSupplyInput {
                outStatus.pointee = .noDataNow
                return nil
            }
            didSupplyInput = true
            outStatus.pointee = .haveData
            return buffer
        }

        guard status != .error, error == nil, convertedBuffer.frameLength > 0 else {
            return
        }

        guard let int16Ptr = convertedBuffer.int16ChannelData?[0] else {
            return
        }

        updateMeterFromInt16(samples: int16Ptr, frameCount: Int(convertedBuffer.frameLength))

        let byteCount = Int(convertedBuffer.frameLength) * MemoryLayout<Int16>.size
        let pcmData = Data(bytes: int16Ptr, count: byteCount)

        var readyChunks: [Data] = []
        queue.sync {
            guard isRunning else { return }

            if fullRecordingPCM.count + pcmData.count <= maxFallbackBytes {
                fullRecordingPCM.append(pcmData)
            }
            pendingSendBuffer.append(pcmData)

            while pendingSendBuffer.count >= chunkByteSize {
                let chunk = pendingSendBuffer.prefix(chunkByteSize)
                readyChunks.append(Data(chunk))
                pendingSendBuffer.removeFirst(chunkByteSize)
            }
        }

        for chunk in readyChunks {
            onPCMChunk?(chunk)
        }
    }

    private func updateMeterFromInt16(samples: UnsafePointer<Int16>, frameCount: Int) {
        guard frameCount > 0 else { return }

        let now = CFAbsoluteTimeGetCurrent()
        var shouldDispatch = false
        let barCount = OverlayViewModel.barCount
        var rawBars = Array(repeating: CGFloat(0.10), count: barCount)

        let segmentSize = max(1, frameCount / barCount)
        let invScale: Float = 1.0 / 32768.0
        for i in 0..<barCount {
            let start = i * segmentSize
            let end = min(frameCount, start + segmentSize)
            if start >= end { continue }

            var sumSquares: Float = 0
            for idx in start..<end {
                let sample = Float(samples[idx]) * invScale
                sumSquares += sample * sample
            }
            let rms = sqrt(sumSquares / Float(end - start))
            let normalized = min(1.0, max(0.10, CGFloat(pow(Double(rms) * 14.0, 0.65))))
            rawBars[i] = normalized
        }

        var outputBars = rawBars
        queue.sync {
            for i in 0..<barCount {
                let target = rawBars[i]
                let current = smoothedBars[i]
                let alpha: CGFloat = target > current ? 0.58 : 0.24
                smoothedBars[i] = current + (target - current) * alpha
            }
            if now - lastMeterDispatchTime >= 0.045 {
                lastMeterDispatchTime = now
                outputBars = smoothedBars
                shouldDispatch = true
            }
        }

        guard shouldDispatch else { return }
        DispatchQueue.main.async { [weak self] in
            self?.onWaveformUpdate?(outputBars)
        }
    }
}
