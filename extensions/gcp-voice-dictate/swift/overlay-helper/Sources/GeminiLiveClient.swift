import Foundation

struct FinalTranscriptionOutput {
    var cleanText: String
    var rawText: String
}

final class GeminiLiveClient: NSObject, URLSessionWebSocketDelegate {
    private let config: SessionConfig
    private let stateQueue = DispatchQueue(label: "com.abrarfahim.gcp-voice-overlay.gemini")

    private var urlSession: URLSession?
    private var webSocketTask: URLSessionWebSocketTask?

    private var isSetupComplete = false
    private var isClosed = false
    private var didSendActivityEnd = false
    private var didReceivePostEndFinalTranscription = false
    private var preSetupAudioChunks: [Data] = []

    private var archivedRawSegments: [String] = []
    private var activeInterimText: String = ""
    private var latestSmartFinalText: String?
    private var verbatimFinalSegments: [String] = []

    private var finishCompletion: ((String?) -> Void)?
    private var settleWorkItem: DispatchWorkItem?
    private var timeoutWorkItem: DispatchWorkItem?

    var onConnectionStateChange: ((Bool) -> Void)?
    var onLiveTranscriptUpdate: ((String) -> Void)?
    var onFatalAuthOrConfigError: ((String) -> Void)?
    var onStreamFallbackActivated: (() -> Void)?

    init(config: SessionConfig) {
        self.config = config
        super.init()
    }

    func connect() {
        let trimmedKey = config.apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedKey.isEmpty,
              let encodedKey = trimmedKey.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
              let wsURL = URL(string: "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=\(encodedKey)")
        else {
            logHelper("GeminiLiveClient: Invalid or empty API key")
            return
        }

        let sessionConfig = URLSessionConfiguration.default
        sessionConfig.timeoutIntervalForRequest = 30
        let session = URLSession(configuration: sessionConfig, delegate: self, delegateQueue: nil)
        let task = session.webSocketTask(with: wsURL)

        stateQueue.sync {
            self.urlSession = session
            self.webSocketTask = task
            self.isSetupComplete = false
            self.isClosed = false
            self.didSendActivityEnd = false
            self.didReceivePostEndFinalTranscription = false
        }

        task.resume()
        receiveNextMessage()
    }

    func sendPCMChunk(_ pcmData: Data) {
        guard !pcmData.isEmpty else { return }

        var shouldSendImmediately = false
        stateQueue.sync {
            guard !isClosed, !didSendActivityEnd else { return }
            if isSetupComplete {
                shouldSendImmediately = true
            } else if preSetupAudioChunks.count < 200 {
                // Buffer up to ~20s of initial speech while WebSocket handshake completes
                preSetupAudioChunks.append(pcmData)
            }
        }

        if shouldSendImmediately {
            transmitAudioChunk(pcmData)
        }
    }

    func finishSession(fullPCM: Data, completion: @escaping (Result<FinalTranscriptionOutput, Error>) -> Void) {
        // Quick energy gate: if less than 120ms of audio captured, nothing to transcribe
        if fullPCM.count < 3840 {
            closeWebSocket()
            completion(.success(FinalTranscriptionOutput(cleanText: "", rawText: "")))
            return
        }

        var canAwaitLive = false
        stateQueue.sync {
            if !isClosed && isSetupComplete && webSocketTask != nil {
                didSendActivityEnd = true
                canAwaitLive = true
            }
        }

        if canAwaitLive {
            awaitLiveFinalTranscript { liveClean in
                self.finalizeWithFallbackIfNeeded(liveResult: liveClean, fullPCM: fullPCM, completion: completion)
            }
        } else {
            closeWebSocket()
            finalizeWithFallbackIfNeeded(liveResult: nil, fullPCM: fullPCM, completion: completion)
        }
    }

    func cancel() {
        closeWebSocket()
    }

    // MARK: - URLSessionWebSocketDelegate

    func urlSession(
        _ session: URLSession,
        webSocketTask: URLSessionWebSocketTask,
        didOpenWithProtocol protocol: String?
    ) {
        logHelper("GeminiLiveClient: WebSocket opened, sending setup")
        sendSetupMessage()
    }

    func urlSession(
        _ session: URLSession,
        webSocketTask: URLSessionWebSocketTask,
        didCloseWith closeCode: URLSessionWebSocketTask.CloseCode,
        reason: Data?
    ) {
        let reasonStr = reason.flatMap { String(data: $0, encoding: .utf8) } ?? "none"
        logHelper("GeminiLiveClient: WebSocket closed code=\(closeCode.rawValue) reason=\(reasonStr)")

        var wasEndedOrClosed = false
        var completedPostEnd = false
        stateQueue.sync {
            wasEndedOrClosed = self.didSendActivityEnd || self.isClosed
            completedPostEnd = self.didReceivePostEndFinalTranscription
            self.isClosed = true
        }

        runOnMainRunLoop { [weak self] in
            self?.onConnectionStateChange?(false)
        }

        if !wasEndedOrClosed && closeCode != .normalClosure {
            let lower = reasonStr.lowercased()
            let isFatalConfig = closeCode.rawValue == 1007
                || closeCode.rawValue == 1008
                || lower.contains("api key")
                || lower.contains("permission")
                || lower.contains("unauthenticated")
                || lower.contains("billing")
                || lower.contains("quota")

            if isFatalConfig {
                let displayReason = reasonStr == "none"
                    ? "Gemini API rejected the connection (code \(closeCode.rawValue)). Check your API key."
                    : reasonStr
                runOnMainRunLoop { [weak self] in
                    self?.onFatalAuthOrConfigError?(displayReason)
                }
            } else {
                runOnMainRunLoop { [weak self] in
                    self?.onStreamFallbackActivated?()
                }
            }
        }

        // Only trust live transcript if finalization arrived AFTER activityEnd; otherwise force full-audio WAV fallback
        let finalOrNil = (closeCode == .normalClosure && completedPostEnd) ? currentBestLiveFinal() : nil
        resolveLiveFinishIfPending(with: finalOrNil)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let error = error {
            logHelper("GeminiLiveClient: WebSocket error: \(error.localizedDescription)")
        }
        runOnMainRunLoop { [weak self] in
            self?.onConnectionStateChange?(false)
        }
        // On socket error, pass nil unless post-end final transcript was already committed so WAV fallback captures the full ending
        let completedPostEnd = stateQueue.sync { self.didReceivePostEndFinalTranscription }
        resolveLiveFinishIfPending(with: completedPostEnd ? currentBestLiveFinal() : nil)
    }

    // MARK: - Live WebSocket Wire Protocol

    private func sendSetupMessage() {
        let modeString = config.cleanupStyle == "verbatim" ? "VERBATIM" : "SMART"
        let langCodes: [String] = (config.languageCode == "auto" || config.languageCode.isEmpty)
            ? []
            : [config.languageCode]

        let vocab = Array(
            config.customVocabulary
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
                .prefix(1000)
        )

        var transcriptionConfig: [String: Any] = [
            "mode": modeString,
            "languageCodes": langCodes
        ]
        if !vocab.isEmpty {
            transcriptionConfig["customVocabulary"] = vocab
        }

        let payload: [String: Any] = [
            "setup": [
                "model": "models/gemini-transcribe-live-1",
                "generationConfig": [
                    "responseModalities": ["TEXT"]
                ],
                "realtimeInputConfig": [
                    "automaticActivityDetection": [
                        "disabled": true
                    ]
                ],
                "inputAudioTranscription": transcriptionConfig
            ]
        ]

        sendJSON(payload)
    }

    private func handleSetupComplete() {
        var bufferedChunks: [Data] = []
        var alreadyEnded = false

        stateQueue.sync {
            guard !isClosed, !isSetupComplete else { return }
            isSetupComplete = true
            alreadyEnded = didSendActivityEnd
            bufferedChunks = preSetupAudioChunks
            preSetupAudioChunks.removeAll()
        }

        logHelper("GeminiLiveClient: setupComplete received, flushing \(bufferedChunks.count) pre-buffered chunks")
        runOnMainRunLoop { [weak self] in
            self?.onConnectionStateChange?(true)
        }

        sendJSON([
            "realtimeInput": [
                "activityStart": [String: Any]()
            ]
        ])

        for chunk in bufferedChunks {
            transmitAudioChunk(chunk)
        }

        if alreadyEnded {
            sendActivityEndFrame()
        }
    }

    private func transmitAudioChunk(_ pcmData: Data) {
        let base64Audio = pcmData.base64EncodedString()
        let payload: [String: Any] = [
            "realtimeInput": [
                "audio": [
                    "data": base64Audio,
                    "mimeType": "audio/pcm;rate=16000"
                ]
            ]
        ]
        sendJSON(payload)
    }

    private func sendActivityEndFrame() {
        sendJSON([
            "realtimeInput": [
                "activityEnd": [String: Any]()
            ]
        ])
    }

    private func sendJSON(_ object: [String: Any]) {
        var task: URLSessionWebSocketTask?
        stateQueue.sync {
            if !isClosed {
                task = self.webSocketTask
            }
        }
        guard let ws = task,
              let data = try? JSONSerialization.data(withJSONObject: object),
              let text = String(data: data, encoding: .utf8)
        else {
            return
        }

        ws.send(.string(text)) { error in
            if let error = error {
                logHelper("GeminiLiveClient: send error: \(error.localizedDescription)")
            }
        }
    }

    private func receiveNextMessage() {
        var task: URLSessionWebSocketTask?
        stateQueue.sync {
            if !isClosed {
                task = self.webSocketTask
            }
        }
        guard let ws = task else { return }

        ws.receive { [weak self] result in
            guard let self = self else { return }
            switch result {
            case .success(let message):
                let jsonData: Data?
                switch message {
                case .string(let str):
                    jsonData = str.data(using: .utf8)
                case .data(let data):
                    jsonData = data
                @unknown default:
                    jsonData = nil
                }

                if let data = jsonData {
                    self.handleIncomingJSONData(data)
                }
                self.receiveNextMessage()

            case .failure(let error):
                logHelper("GeminiLiveClient: receive terminated: \(error.localizedDescription)")
                let completedPostEnd = self.stateQueue.sync { self.didReceivePostEndFinalTranscription }
                self.resolveLiveFinishIfPending(with: completedPostEnd ? self.currentBestLiveFinal() : nil)
            }
        }
    }

    private func handleIncomingJSONData(_ data: Data) {
        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return
        }

        if root["setupComplete"] != nil || root["setup_complete"] != nil {
            handleSetupComplete()
            return
        }

        guard let sc = (root["serverContent"] ?? root["server_content"]) as? [String: Any] else {
            return
        }

        var livePreviewToEmit: String?
        var shouldScheduleQuickSettle = false
        var shouldResolveImmediately = false

        stateQueue.sync {
            // 1. Interim live words while user speaks
            if let interimObj = (sc["interimInputTranscription"] ?? sc["interim_input_transcription"]) as? [String: Any],
               let interimText = interimObj["text"] as? String {
                let trimmed = interimText.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty {
                    activeInterimText = trimmed
                    livePreviewToEmit = composedRawTranscriptUnsafe()
                }
            }

            // 2. Finalized turn transcription (SMART cleaned or VERBATIM)
            if let finalObj = (sc["inputTranscription"] ?? sc["input_transcription"]) as? [String: Any] {
                let finalText = (finalObj["text"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                if !activeInterimText.isEmpty {
                    archivedRawSegments.append(activeInterimText)
                    activeInterimText = ""
                }

                if config.cleanupStyle == "verbatim" {
                    if !finalText.isEmpty {
                        verbatimFinalSegments.append(finalText)
                    }
                    livePreviewToEmit = verbatimFinalSegments.joined(separator: " ")
                } else {
                    latestSmartFinalText = finalText
                    if !finalText.isEmpty {
                        livePreviewToEmit = finalText
                    }
                }

                if didSendActivityEnd {
                    didReceivePostEndFinalTranscription = true
                    shouldScheduleQuickSettle = true
                }
            }

            let turnDone = (sc["turnComplete"] as? Bool == true)
                || (sc["turn_complete"] as? Bool == true)
                || (sc["generationComplete"] as? Bool == true)
                || (sc["generation_complete"] as? Bool == true)

            if didSendActivityEnd && turnDone {
                didReceivePostEndFinalTranscription = true
                shouldResolveImmediately = true
            }
        }

        if let preview = livePreviewToEmit, !preview.isEmpty {
            runOnMainRunLoop { [weak self] in
                self?.onLiveTranscriptUpdate?(preview)
            }
        }

        if shouldResolveImmediately {
            resolveLiveFinishIfPending(with: currentBestLiveFinal())
        } else if shouldScheduleQuickSettle {
            scheduleQuickSettleResolution()
        }
    }

    private func composedRawTranscriptUnsafe() -> String {
        var parts = archivedRawSegments
        if !activeInterimText.isEmpty {
            parts.append(activeInterimText)
        }
        return parts.joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func currentBestLiveFinal() -> String? {
        return stateQueue.sync {
            if config.cleanupStyle == "verbatim" {
                let joined = verbatimFinalSegments.joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
                return joined.isEmpty ? nil : joined
            } else {
                if let smart = latestSmartFinalText, !smart.isEmpty {
                    return smart
                }
                return nil
            }
        }
    }

    private func currentRawCaptured() -> String {
        return stateQueue.sync {
            composedRawTranscriptUnsafe()
        }
    }

    private func awaitLiveFinalTranscript(completion: @escaping (String?) -> Void) {
        stateQueue.sync {
            self.finishCompletion = completion
        }

        sendActivityEndFrame()

        let timeout = DispatchWorkItem { [weak self] in
            guard let self = self else { return }
            logHelper("GeminiLiveClient: live finalization timed out after 3.2s, falling back to full WAV")
            let completedPostEnd = self.stateQueue.sync { self.didReceivePostEndFinalTranscription }
            // On timeout before post-end completion, pass nil so WAV fallback transcribes the entire recording without dropping the ending
            self.resolveLiveFinishIfPending(with: completedPostEnd ? self.currentBestLiveFinal() : nil)
        }
        stateQueue.sync {
            self.timeoutWorkItem = timeout
        }
        DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + 3.2, execute: timeout)
    }

    private func scheduleQuickSettleResolution() {
        let item = DispatchWorkItem { [weak self] in
            guard let self = self else { return }
            self.resolveLiveFinishIfPending(with: self.currentBestLiveFinal())
        }
        stateQueue.sync {
            self.settleWorkItem?.cancel()
            self.settleWorkItem = item
        }
        DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + 0.14, execute: item)
    }

    private func resolveLiveFinishIfPending(with text: String?) {
        var callback: ((String?) -> Void)?
        stateQueue.sync {
            self.settleWorkItem?.cancel()
            self.settleWorkItem = nil
            self.timeoutWorkItem?.cancel()
            self.timeoutWorkItem = nil
            callback = self.finishCompletion
            self.finishCompletion = nil
        }

        if let cb = callback {
            closeWebSocket()
            cb(text)
        }
    }

    private func closeWebSocket() {
        var task: URLSessionWebSocketTask?
        var session: URLSession?
        stateQueue.sync {
            isClosed = true
            task = webSocketTask
            session = urlSession
            webSocketTask = nil
            urlSession = nil
        }
        task?.cancel(with: .normalClosure, reason: nil)
        session?.finishTasksAndInvalidate()
    }

    // MARK: - Synchronous Fallback & Optional AI Agent Polish

    private func finalizeWithFallbackIfNeeded(
        liveResult: String?,
        fullPCM: Data,
        completion: @escaping (Result<FinalTranscriptionOutput, Error>) -> Void
    ) {
        let rawCaptured = currentRawCaptured()

        if let liveClean = liveResult?.trimmingCharacters(in: .whitespacesAndNewlines), !liveClean.isEmpty {
            let effectiveRaw = rawCaptured.isEmpty ? liveClean : rawCaptured
            maybePolishForAgent(cleanCandidate: liveClean, rawText: effectiveRaw, completion: completion)
            return
        }

        // Fallback: synchronous REST transcription using full recorded 16kHz PCM wrapped as WAV
        logHelper("GeminiLiveClient: running synchronous WAV fallback (\(fullPCM.count) PCM bytes)")
        let wavData = Self.buildWAVData(fromPCM16Mono16k: fullPCM)

        // Retain `self` strongly for the duration of the short REST request chain so completion is never orphaned
        transcribeWAVWithGeminiTranscribe1(wavData: wavData) { result in
            switch result {
            case .success(let text) where !text.isEmpty:
                let effectiveRaw = rawCaptured.isEmpty ? text : rawCaptured
                self.maybePolishForAgent(cleanCandidate: text, rawText: effectiveRaw, completion: completion)

            default:
                self.transcribeWAVWithFlashLite(wavData: wavData) { flashResult in
                    switch flashResult {
                    case .success(let flashText) where !flashText.isEmpty:
                        let effectiveRaw = rawCaptured.isEmpty ? flashText : rawCaptured
                        self.maybePolishForAgent(cleanCandidate: flashText, rawText: effectiveRaw, completion: completion)

                    case .success:
                        let fallbackCandidate = self.fallbackFromRawCaptured(rawCaptured)
                        let effectiveRaw = rawCaptured.isEmpty ? fallbackCandidate : rawCaptured
                        self.maybePolishForAgent(cleanCandidate: fallbackCandidate, rawText: effectiveRaw, completion: completion)

                    case .failure(let err):
                        if !rawCaptured.isEmpty {
                            let fallbackCandidate = self.fallbackFromRawCaptured(rawCaptured)
                            self.maybePolishForAgent(cleanCandidate: fallbackCandidate, rawText: rawCaptured, completion: completion)
                        } else {
                            completion(.failure(err))
                        }
                    }
                }
            }
        }
    }

    private func fallbackFromRawCaptured(_ rawCaptured: String) -> String {
        if config.cleanupStyle == "verbatim" {
            return rawCaptured
        }
        return Self.localFillerCleanup(rawCaptured)
    }

    private func maybePolishForAgent(
        cleanCandidate: String,
        rawText: String,
        completion: @escaping (Result<FinalTranscriptionOutput, Error>) -> Void
    ) {
        guard config.cleanupStyle == "agent_prompt", !cleanCandidate.isEmpty else {
            completion(.success(FinalTranscriptionOutput(cleanText: cleanCandidate, rawText: rawText)))
            return
        }

        polishPromptWithFlashLite(text: cleanCandidate) { polished in
            let finalClean = (polished?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap {
                $0.isEmpty ? nil : $0
            } ?? cleanCandidate
            completion(.success(FinalTranscriptionOutput(cleanText: finalClean, rawText: rawText)))
        }
    }

    private func transcribeWAVWithGeminiTranscribe1(
        wavData: Data,
        completion: @escaping (Result<String, Error>) -> Void
    ) {
        let key = config.apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let encodedKey = key.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
              let url = URL(string: "https://generativelanguage.googleapis.com/v1beta/models/gemini-transcribe-1:generateContent?key=\(encodedKey)")
        else {
            completion(.failure(NSError(domain: "GeminiLiveClient", code: -10, userInfo: [NSLocalizedDescriptionKey: "Invalid Gemini API key."])))
            return
        }

        let modeString = config.cleanupStyle == "verbatim" ? "VERBATIM" : "SMART"
        var audioTxConfig: [String: Any] = ["mode": modeString]
        if config.languageCode != "auto" && !config.languageCode.isEmpty {
            audioTxConfig["languageCodes"] = [config.languageCode]
        }
        let vocab = config.customVocabulary.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        if !vocab.isEmpty {
            audioTxConfig["customVocabulary"] = Array(vocab.prefix(1000))
        }

        let body: [String: Any] = [
            "contents": [
                [
                    "parts": [
                        [
                            "inlineData": [
                                "mimeType": "audio/wav",
                                "data": wavData.base64EncodedString()
                            ]
                        ]
                    ]
                ]
            ],
            "generationConfig": [
                "audioTranscriptionConfig": audioTxConfig
            ]
        ]

        performGenerateContentRequest(url: url, body: body, timeout: 10.0, completion: completion)
    }

    private func transcribeWAVWithFlashLite(
        wavData: Data,
        completion: @escaping (Result<String, Error>) -> Void
    ) {
        let key = config.apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let encodedKey = key.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
              let url = URL(string: "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=\(encodedKey)")
        else {
            completion(.failure(NSError(domain: "GeminiLiveClient", code: -11, userInfo: [NSLocalizedDescriptionKey: "Invalid Gemini API key."])))
            return
        }

        let vocabHint = config.customVocabulary.filter { !$0.isEmpty }.joined(separator: ", ")
        let instruction: String
        if config.cleanupStyle == "verbatim" {
            instruction = "Transcribe the spoken audio accurately word-for-word. If the audio is silent, output nothing. Preferred terms: \(vocabHint). Output ONLY the transcript text."
        } else {
            instruction = "Transcribe the spoken audio into clean, crisp text. Remove filler words (um, uh, er, like, you know), stutters, and false starts. Resolve spoken self-corrections naturally and apply clean punctuation and capitalization. If the audio contains only silence or background noise, output nothing. Preferred technical terms: \(vocabHint). Output ONLY the cleaned transcript with no quotes or commentary."
        }

        let body: [String: Any] = [
            "contents": [
                [
                    "parts": [
                        ["text": instruction],
                        [
                            "inlineData": [
                                "mimeType": "audio/wav",
                                "data": wavData.base64EncodedString()
                            ]
                        ]
                    ]
                ]
            ],
            "generationConfig": [
                "temperature": 0.1
            ]
        ]

        performGenerateContentRequest(url: url, body: body, timeout: 10.0, completion: completion)
    }

    private func polishPromptWithFlashLite(text: String, completion: @escaping (String?) -> Void) {
        let key = config.apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let encodedKey = key.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
              let url = URL(string: "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=\(encodedKey)")
        else {
            completion(nil)
            return
        }

        let vocabHint = config.customVocabulary.filter { !$0.isEmpty }.joined(separator: ", ")
        let prompt = """
        Clean and tighten the following dictated voice transcript into a clear, natural prompt/message. \
        Remove any remaining filler words, repetitions, or false starts while keeping the speaker's exact intent, first-person voice, and all technical terms (\(vocabHint)). \
        Use numbered or bulleted items only if multiple distinct steps were dictated. \
        Output ONLY the cleaned text with no preamble or surrounding quotes.

        Transcript:
        \(text)
        """

        let body: [String: Any] = [
            "contents": [
                [
                    "parts": [
                        ["text": prompt]
                    ]
                ]
            ],
            "generationConfig": [
                "temperature": 0.1
            ]
        ]

        performGenerateContentRequest(url: url, body: body, timeout: 4.5) { result in
            switch result {
            case .success(let polished):
                completion(polished)
            case .failure:
                completion(nil)
            }
        }
    }

    private func performGenerateContentRequest(
        url: URL,
        body: [String: Any],
        timeout: TimeInterval,
        completion: @escaping (Result<String, Error>) -> Void
    ) {
        guard let httpBody = try? JSONSerialization.data(withJSONObject: body) else {
            completion(.failure(NSError(domain: "GeminiLiveClient", code: -12, userInfo: [NSLocalizedDescriptionKey: "Failed to encode request JSON."])))
            return
        }

        var request = URLRequest(url: url, timeoutInterval: timeout)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = httpBody

        URLSession.shared.dataTask(with: request) { data, response, error in
            if let error = error {
                completion(.failure(error))
                return
            }

            guard let data = data else {
                completion(.success(""))
                return
            }

            if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
                let apiMsg = Self.extractAPIErrorMessage(from: data) ?? "HTTP \(http.statusCode)"
                logHelper("GeminiLiveClient REST error (\(http.statusCode)): \(apiMsg)")
                completion(.failure(NSError(domain: "GeminiAPI", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: apiMsg])))
                return
            }

            guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let candidates = root["candidates"] as? [[String: Any]],
                  let first = candidates.first,
                  let content = first["content"] as? [String: Any],
                  let parts = content["parts"] as? [[String: Any]]
            else {
                completion(.success(""))
                return
            }

            let combined = parts.compactMap { part -> String? in
                if let t = part["text"] as? String { return t }
                if let tx = (part["audioTranscription"] ?? part["audio_transcription"]) as? [String: Any],
                   let t = tx["text"] as? String {
                    return t
                }
                return nil
            }
            .joined(separator: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)

            completion(.success(combined))
        }.resume()
    }

    private static func extractAPIErrorMessage(from data: Data) -> String? {
        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let err = root["error"] as? [String: Any],
              let msg = err["message"] as? String
        else {
            return nil
        }
        return msg
    }

    static func localFillerCleanup(_ input: String) -> String {
        guard !input.isEmpty else { return "" }
        let pattern = "\\b(um+|uh+|er+|ah+|hmm+)\\b[,.]?\\s*"
        var cleaned = input
        if let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) {
            let range = NSRange(cleaned.startIndex..<cleaned.endIndex, in: cleaned)
            cleaned = regex.stringByReplacingMatches(in: cleaned, options: [], range: range, withTemplate: "")
        }
        cleaned = cleaned.replacingOccurrences(of: "  +", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if let first = cleaned.first {
            cleaned = String(first).uppercased() + cleaned.dropFirst()
        }
        return cleaned
    }

    static func buildWAVData(fromPCM16Mono16k pcm: Data) -> Data {
        var header = Data(capacity: 44 + pcm.count)
        let sampleRate: UInt32 = 16000
        let channels: UInt16 = 1
        let bitsPerSample: UInt16 = 16
        let byteRate: UInt32 = sampleRate * UInt32(channels) * UInt32(bitsPerSample / 8)
        let blockAlign: UInt16 = channels * (bitsPerSample / 8)
        let dataSize = UInt32(pcm.count)
        let chunkSize = 36 + dataSize

        header.append("RIFF".data(using: .ascii)!)
        var leChunkSize = chunkSize.littleEndian
        header.append(Data(bytes: &leChunkSize, count: 4))
        header.append("WAVE".data(using: .ascii)!)
        header.append("fmt ".data(using: .ascii)!)

        var subchunk1Size: UInt32 = 16
        subchunk1Size = subchunk1Size.littleEndian
        header.append(Data(bytes: &subchunk1Size, count: 4))

        var audioFormat: UInt16 = 1 // PCM
        audioFormat = audioFormat.littleEndian
        header.append(Data(bytes: &audioFormat, count: 2))

        var leChannels = channels.littleEndian
        header.append(Data(bytes: &leChannels, count: 2))

        var leSampleRate = sampleRate.littleEndian
        header.append(Data(bytes: &leSampleRate, count: 4))

        var leByteRate = byteRate.littleEndian
        header.append(Data(bytes: &leByteRate, count: 4))

        var leBlockAlign = blockAlign.littleEndian
        header.append(Data(bytes: &leBlockAlign, count: 2))

        var leBitsPerSample = bitsPerSample.littleEndian
        header.append(Data(bytes: &leBitsPerSample, count: 2))

        header.append("data".data(using: .ascii)!)
        var leDataSize = dataSize.littleEndian
        header.append(Data(bytes: &leDataSize, count: 4))

        header.append(pcm)
        return header
    }
}
