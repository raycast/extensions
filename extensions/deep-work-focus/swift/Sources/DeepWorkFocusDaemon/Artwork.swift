import AppKit
import FocusCore
import Foundation
import ImageIO

struct LoadedArtwork: @unchecked Sendable {
    let id: String
    let image: CGImage
    let metadata: ArtMetadata
}

private final class MuseumRedirectDelegate: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        guard let url = request.url, ArtCatalog.isAllowedMuseumImageURL(url) else {
            completionHandler(nil)
            return
        }
        completionHandler(request)
    }
}

final class ArtworkManager: @unchecked Sendable {
    private let ipc: DaemonIPC
    private let bundledArtURL: URL
    private let workQueue = DispatchQueue(label: "com.aesadde.deep-work-focus.artwork", qos: .utility)
    private let lock = NSLock()

    private var artConfig: FocusArtConfig
    private var maxPixelSize: Int = 2560
    private var scheduler = ArtPoolScheduler()
    private var rng = SystemRandomNumberGenerator()
    private var localFiles: [String: URL] = [:]
    private var cachedMuseumItems: [String: (imageURL: URL, metadata: ArtMetadata)] = [:]
    private var fetchTask: Task<Void, Never>? = nil
    private var museumSearchQueued = false
    private var fetchedTheme: String? = nil
    /// Theme key -> cache keys ("artic-123") fetched for that theme. Persisted to art-cache/themes.json.
    private var themeIndex: [String: [String]] = [:]
    private var readyTheme: String?
    private var themeIndexLoaded = false

    private let urlSession: URLSession

    init(ipc: DaemonIPC, artConfig: FocusArtConfig) {
        self.ipc = ipc
        self.artConfig = artConfig

        // Raycast may install the executable as compiled_raycast_swift/swift
        // or inside that directory as DeepWorkFocusDaemon.
        let binDir = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent()
        let compiledDir = binDir.lastPathComponent == "swift" ? binDir.deletingLastPathComponent() : binDir
        self.bundledArtURL = compiledDir.deletingLastPathComponent().appendingPathComponent("art", isDirectory: true)

        let sessionConfig = URLSessionConfiguration.ephemeral
        sessionConfig.timeoutIntervalForRequest = ArtCatalog.downloadTimeoutSec
        sessionConfig.timeoutIntervalForResource = ArtCatalog.downloadTimeoutSec
        sessionConfig.waitsForConnectivity = false
        self.urlSession = URLSession(configuration: sessionConfig, delegate: MuseumRedirectDelegate(), delegateQueue: nil)
    }

    func updateConfig(_ config: FocusArtConfig, maxDisplayPixels: Int) {
        lock.lock()
        artConfig = config
        maxPixelSize = max(1280, maxDisplayPixels)
        lock.unlock()

        // Folder enumeration and cache reads belong to loadNextArtworkSync.
        if config.museum {
            startMuseumFetchIfNeeded()
        } else {
            cancelMuseumFetch()
        }
    }

    func stop() {
        cancelMuseumFetch()
    }

    private func cancelMuseumFetch() {
        lock.lock()
        let task = fetchTask
        readyTheme = nil
        fetchTask = nil
        museumSearchQueued = false
        lock.unlock()
        task?.cancel()
    }

    func takeReadyTheme() -> String? {
        lock.lock()
        defer { lock.unlock() }
        let theme = readyTheme
        readyTheme = nil
        return theme
    }

    func loadNextArtwork(museumOnly: Bool = false, completion: @escaping @Sendable (LoadedArtwork?) -> Void) {
        workQueue.async { [weak self] in
            guard let self else {
                completion(nil)
                return
            }
            let art = self.loadNextArtworkSync(museumOnly: museumOnly)
            completion(art)
        }
    }

    private func loadNextArtworkSync(museumOnly: Bool) -> LoadedArtwork? {
        scanLocalFolder()
        scanCacheFolder()

        lock.lock()
        let cfg = artConfig
        let targetPixels = maxPixelSize
        let localSnapshot = museumOnly ? [:] : localFiles
        let museumSnapshot = cachedMuseumItems
        scheduler.updatePools(
            local: Array(localSnapshot.keys).sorted(),
            museum: cfg.museum ? Array(museumSnapshot.keys).sorted() : []
        )
        lock.unlock()

        // Remove failed candidates from this draw so corrupt images cannot
        // starve a good file or repeatedly trigger expensive decodes.
        var remainingLocal = Set(localSnapshot.keys)
        var remainingMuseum = cfg.museum ? Set(museumSnapshot.keys) : []
        while !remainingLocal.isEmpty || !remainingMuseum.isEmpty {
            lock.lock()
            let nextId = scheduler.nextId(using: &rng)
            lock.unlock()
            guard let id = nextId else { break }

            if let localURL = localSnapshot[id] {
                if let cgImage = downsampleImage(at: localURL, maxPixels: targetPixels) {
                    let stem = localURL.deletingPathExtension().lastPathComponent
                    let meta = ArtMetadata(
                        id: id,
                        source: .local,
                        title: stem,
                        artist: "Local Collection",
                        date: "",
                        sourceUrl: localURL.path,
                        lastUsedAt: FocusWire.nowMs()
                    )
                    return LoadedArtwork(id: id, image: cgImage, metadata: meta)
                }
            } else if let cached = museumSnapshot[id] {
                if let cgImage = downsampleImage(at: cached.imageURL, maxPixels: targetPixels) {
                    var meta = cached.metadata
                    meta.lastUsedAt = FocusWire.nowMs()
                    touchCachedMetadata(meta)
                    return LoadedArtwork(id: id, image: cgImage, metadata: meta)
                } else {
                    // Corrupt cached image: remove from cache
                    removeCorruptCacheEntry(key: id)
                }
            }
            remainingLocal.remove(id)
            remainingMuseum.remove(id)
            scheduler.updatePools(local: remainingLocal.sorted(), museum: remainingMuseum.sorted())
        }

        if museumOnly { return nil }

        // The bundled museum image is also subject to the user's preference.
        if cfg.museum {
            if let fallback = loadBundledFallback(maxPixels: targetPixels) {
                return fallback
            }
        }

        // If museum art is disabled and local images failed, return nil -> solid dark background
        return nil
    }

    private func loadBundledFallback(maxPixels: Int) -> LoadedArtwork? {
        let imgURL = bundledArtURL.appendingPathComponent("fallback.jpg")
        guard let cgImage = downsampleImage(at: imgURL, maxPixels: maxPixels) else {
            return nil
        }

        var title = "A Sunday on La Grande Jatte — 1884"
        var artist = "Georges Seurat"
        var date = "1884–1886"

        let creditsURL = bundledArtURL.appendingPathComponent("credits.json")
        if let data = try? Data(contentsOf: creditsURL),
           let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let fb = json["fallback"] as? [String: Any]
        {
            if let t = fb["title"] as? String, !t.isEmpty { title = t }
            if let a = fb["artist"] as? String, !a.isEmpty { artist = a }
            if let d = fb["date"] as? String { date = d }
        }

        let meta = ArtMetadata(
            id: "fallback",
            source: .fallback,
            title: title,
            artist: artist,
            date: date,
            sourceUrl: imgURL.path,
            lastUsedAt: FocusWire.nowMs()
        )
        return LoadedArtwork(id: "fallback", image: cgImage, metadata: meta)
    }

    private func scanLocalFolder() {
        lock.lock()
        let folder = artConfig.folder
        lock.unlock()

        guard let folder, !folder.isEmpty else {
            lock.lock()
            localFiles = [:]
            lock.unlock()
            return
        }

        let dirURL = URL(fileURLWithPath: folder, isDirectory: true)
        guard let entries = try? FileManager.default.contentsOfDirectory(
            at: dirURL,
            includingPropertiesForKeys: [.isRegularFileKey, .isSymbolicLinkKey],
            options: [.skipsHiddenFiles, .skipsSubdirectoryDescendants]
        ) else {
            lock.lock()
            localFiles = [:]
            lock.unlock()
            return
        }

        var map: [String: URL] = [:]
        for url in entries {
            let vals = try? url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
            guard vals?.isRegularFile == true, vals?.isSymbolicLink != true else { continue }
            guard ArtCatalog.isSupportedLocalFilename(url.lastPathComponent) else { continue }
            map["local-\(url.lastPathComponent)"] = url
        }

        lock.lock()
        localFiles = map
        lock.unlock()
    }

    private func scanCacheFolder() {
        let cacheDir = ipc.artCacheURL
        guard let entries = try? FileManager.default.contentsOfDirectory(
            at: cacheDir,
            includingPropertiesForKeys: [.fileSizeKey],
            options: [.skipsHiddenFiles]
        ) else {
            return
        }

        let decoder = FocusWire.makeDecoder()
        var found: [String: (imageURL: URL, metadata: ArtMetadata)] = [:]
        for url in entries where url.pathExtension == "json" {
            let stem = url.deletingPathExtension().lastPathComponent
            let imgURL = cacheDir.appendingPathComponent("\(stem).jpg")
            guard FileManager.default.fileExists(atPath: imgURL.path),
                  let data = try? ipc.readDataNoFollow(at: url),
                  let meta = try? decoder.decode(ArtMetadata.self, from: data),
                  meta.cacheKey == stem, meta.source == .met || meta.source == .artic,
                  Int(meta.id) != nil,
                  (try? imgURL.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink) == false
            else {
                continue
            }
            found[stem] = (imgURL, meta)
        }

        lock.lock()
        loadThemeIndexLocked()
        let theme = Self.themeKey(artConfig.theme)
        if !theme.isEmpty {
            // Only show artworks fetched for this theme. Unknown/offline theme -> empty,
            // which falls back to the local folder and then the bundled fallback image.
            let allowed = Set(themeIndex[theme] ?? [])
            found = found.filter { allowed.contains($0.key) }
        }
        cachedMuseumItems = found
        lock.unlock()
    }

    static func themeKey(_ theme: String) -> String {
        theme.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    private var themeIndexURL: URL { ipc.artCacheURL.appendingPathComponent("themes.json") }

    private func loadThemeIndexLocked() {
        guard !themeIndexLoaded else { return }
        themeIndexLoaded = true
        if let data = try? Data(contentsOf: themeIndexURL),
           let obj = try? JSONDecoder().decode([String: [String]].self, from: data) {
            themeIndex = obj
        }
    }

    private func recordThemeKeys(theme: String, keys: [String]) {
        guard !theme.isEmpty, !keys.isEmpty else { return }
        lock.lock()
        loadThemeIndexLocked()
        var set = themeIndex[theme] ?? []
        for k in keys where !set.contains(k) { set.append(k) }
        if set.count > 120 { set.removeFirst(set.count - 120) }
        themeIndex[theme] = set
        if !Task.isCancelled, artConfig.museum, theme == Self.themeKey(artConfig.theme) {
            readyTheme = theme
        }
        let snapshot = themeIndex
        lock.unlock()
        if let data = try? JSONEncoder().encode(snapshot) {
            try? data.write(to: themeIndexURL, options: .atomic)
        }
    }

    private func touchCachedMetadata(_ meta: ArtMetadata) {
        let metaURL = ipc.artCacheURL.appendingPathComponent("\(meta.cacheKey).json")
        if let data = try? FocusWire.makeEncoder().encode(meta) {
            try? ipc.writeAtomicPrivate(data, to: metaURL)
        }
    }

    private func removeCorruptCacheEntry(key: String) {
        let imgURL = ipc.artCacheURL.appendingPathComponent("\(key).jpg")
        let metaURL = ipc.artCacheURL.appendingPathComponent("\(key).json")
        _ = unlink(imgURL.path)
        _ = unlink(metaURL.path)
    }

    private func startMuseumFetchIfNeeded() {
        lock.lock()
        let wantedTheme = Self.themeKey(artConfig.theme)
        if museumSearchQueued, fetchedTheme != wantedTheme {
            // Theme changed while running: cancel and restart for the new theme.
            let old = fetchTask
            lock.unlock()
            old?.cancel()
            lock.lock()
            museumSearchQueued = false
        }
        guard artConfig.museum, !museumSearchQueued else {
            lock.unlock()
            return
        }
        museumSearchQueued = true
        fetchedTheme = wantedTheme
        let task = Task.detached(priority: .utility) { [weak self] in
            guard let self else { return }
            await self.fetchMuseumBatch()
        }
        fetchTask = task
        lock.unlock()
    }

    private func fetchMuseumBatch() async {
        // 1. Ensure both seeds are cached first (default mix only; themed sessions use search results)
        for seed in (Self.themeKey(artConfigSnapshotTheme()).isEmpty ? ArtCatalog.museumSeeds : []) {
            if Task.isCancelled { return }
            let key = "\(seed.source.rawValue)-\(seed.id)"
            if isCached(key: key) { continue }
            switch seed.source {
            case .artic:
                await fetchArticItem(id: seed.id)
            case .met:
                await fetchMetItem(id: seed.id)
            default:
                break
            }
        }

        // 2. Fetch search lists for rotation
        if Task.isCancelled { return }
        let theme = Self.themeKey(artConfigSnapshotTheme())
        let articIds = await searchArticIds(theme: theme)
        let metIds = await searchMetIds(theme: theme)

        // Interleave up to 8 artworks per session launch so cache fills gently
        let maxPerSource = 4
        var pairs: [(ArtSourceKind, String)] = []
        let count = max(min(articIds.count, maxPerSource), min(metIds.count, maxPerSource))
        for i in 0..<count {
            if i < min(articIds.count, maxPerSource) {
                pairs.append((.artic, articIds[i]))
            }
            if i < min(metIds.count, maxPerSource) {
                pairs.append((.met, metIds[i]))
            }
        }

        for (source, id) in pairs {
            if Task.isCancelled { return }
            let key = "\(source.rawValue)-\(id)"
            if isCached(key: key) {
                recordThemeKeys(theme: theme, keys: [key])
                continue
            }
            if source == .artic {
                await fetchArticItem(id: id)
            } else {
                await fetchMetItem(id: id)
            }
            if isCached(key: key) { recordThemeKeys(theme: theme, keys: [key]) }
        }
    }

    private func isCached(key: String) -> Bool {
        let imgPath = ipc.artCacheURL.appendingPathComponent("\(key).jpg").path
        let metaPath = ipc.artCacheURL.appendingPathComponent("\(key).json").path
        return FileManager.default.fileExists(atPath: imgPath) && FileManager.default.fileExists(atPath: metaPath)
    }

    private func artConfigSnapshotTheme() -> String {
        lock.lock(); defer { lock.unlock() }
        return artConfig.theme
    }

    private static func searchURL(base: String, theme: String) -> URL? {
        let q = theme.isEmpty ? "landscape" : theme
        let enc = q.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "landscape"
        return URL(string: base + enc)
    }

    private func searchArticIds(theme: String) async -> [String] {
        guard let url = Self.searchURL(base: "https://api.artic.edu/api/v1/artworks/search?limit=40&q=", theme: theme),
              let data = await downloadValidated(url: url),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let items = obj["data"] as? [[String: Any]]
        else {
            return []
        }
        return items.compactMap { item -> String? in
            if let idInt = item["id"] as? Int { return String(idInt) }
            if let idStr = item["id"] as? String, let id = Int(idStr) { return String(id) }
            return nil
        }.shuffled()
    }

    private func searchMetIds(theme: String) async -> [String] {
        guard let url = Self.searchURL(base: ArtCatalog.metSearchBaseURL, theme: theme),
              let data = await downloadValidated(url: url),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let ids = obj["objectIDs"] as? [Int]
        else {
            return []
        }
        return Array(ids.prefix(80)).shuffled().map(String.init)
    }

    private func fetchArticItem(id: String) async {
        guard let url = URL(string: "https://api.artic.edu/api/v1/artworks/\(id)"),
              let data = await downloadValidated(url: url),
              let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let item = root["data"] as? [String: Any],
              let isPD = item["is_public_domain"] as? Bool, isPD,
              let imageId = item["image_id"] as? String, !imageId.isEmpty,
              let config = root["config"] as? [String: Any],
              let iiifBase = config["iiif_url"] as? String, !iiifBase.isEmpty
        else {
            return
        }

        let trimmedBase = iiifBase.hasSuffix("/") ? String(iiifBase.dropLast()) : iiifBase
        guard let imgURL = URL(string: "\(trimmedBase)/\(imageId)/full/1686,/0/default.jpg"),
              ArtCatalog.isAllowedMuseumImageURL(imgURL)
        else {
            return
        }

        let title = (item["title"] as? String) ?? "Untitled"
        let artist = (item["artist_title"] as? String) ?? "Unknown Artist"
        let date = (item["date_display"] as? String) ?? ""

        let meta = ArtMetadata(
            id: id,
            source: .artic,
            title: title,
            artist: artist,
            date: date,
            sourceUrl: imgURL.absoluteString,
            lastUsedAt: FocusWire.nowMs()
        )
        await downloadAndCacheImage(url: imgURL, metadata: meta)
    }

    private func fetchMetItem(id: String) async {
        guard let url = URL(string: "https://collectionapi.metmuseum.org/public/collection/v1/objects/\(id)"),
              let data = await downloadValidated(url: url),
              let item = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let isPD = item["isPublicDomain"] as? Bool, isPD,
              let primaryImage = item["primaryImage"] as? String, !primaryImage.isEmpty,
              let imgURL = URL(string: primaryImage),
              ArtCatalog.isAllowedMuseumImageURL(imgURL)
        else {
            return
        }

        let title = (item["title"] as? String) ?? "Untitled"
        let artist = (item["artistDisplayName"] as? String) ?? "Unknown Artist"
        let date = (item["objectDate"] as? String) ?? ""

        let meta = ArtMetadata(
            id: id,
            source: .met,
            title: title,
            artist: artist,
            date: date,
            sourceUrl: imgURL.absoluteString,
            lastUsedAt: FocusWire.nowMs()
        )
        await downloadAndCacheImage(url: imgURL, metadata: meta)
    }

    private func downloadValidated(url: URL) async -> Data? {
        guard !Task.isCancelled, ArtCatalog.isAllowedMuseumImageURL(url) else { return nil }
        var req = URLRequest(url: url)
        req.timeoutInterval = ArtCatalog.downloadTimeoutSec
        req.setValue("DeepWorkFocus/1.0 (macOS)", forHTTPHeaderField: "User-Agent")

        do {
            let (bytes, response) = try await urlSession.bytes(for: req)
            defer { bytes.task.cancel() }
            guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
                return nil
            }
            if let finalURL = http.url, !ArtCatalog.isAllowedMuseumImageURL(finalURL) {
                return nil
            }
            guard response.expectedContentLength <= ArtCatalog.maxDownloadBytes else { return nil }
            var data = Data()
            for try await byte in bytes {
                guard data.count < ArtCatalog.maxDownloadBytes else { return nil }
                data.append(byte)
            }
            return data
        } catch {
            return nil
        }
    }

    private func downloadAndCacheImage(url: URL, metadata: ArtMetadata) async {
        guard let imgData = await downloadValidated(url: url) else { return }
        // Validate decode before atomic caching
        guard let src = CGImageSourceCreateWithData(imgData as CFData, nil),
              CGImageSourceGetCount(src) > 0,
              CGImageSourceCreateThumbnailAtIndex(src, 0, [
                  kCGImageSourceCreateThumbnailFromImageAlways: true,
                  kCGImageSourceShouldCacheImmediately: true,
                  kCGImageSourceThumbnailMaxPixelSize: 256
              ] as CFDictionary) != nil, !Task.isCancelled
        else {
            return
        }

        let key = metadata.cacheKey
        let imgURL = ipc.artCacheURL.appendingPathComponent("\(key).jpg")
        let metaURL = ipc.artCacheURL.appendingPathComponent("\(key).json")

        do {
            try ipc.writeAtomicPrivate(imgData, to: imgURL)
            let metaData = try FocusWire.makeEncoder().encode(metadata)
            try ipc.writeAtomicPrivate(metaData, to: metaURL)
            evictCacheIfNeeded()
            scanCacheFolder()
        } catch {
            return
        }
    }

    private func evictCacheIfNeeded() {
        let cacheDir = ipc.artCacheURL
        guard let files = try? FileManager.default.contentsOfDirectory(
            at: cacheDir,
            includingPropertiesForKeys: [.fileSizeKey],
            options: [.skipsHiddenFiles]
        ) else {
            return
        }

        let decoder = FocusWire.makeDecoder()
        var entries: [ArtCacheEntry] = []
        for url in files where url.pathExtension == "jpg" {
            let key = url.deletingPathExtension().lastPathComponent
            let metaURL = cacheDir.appendingPathComponent("\(key).json")
            let imgSize = Int64((try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)
            let metaSize = Int64((try? metaURL.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)
            let lastUsed: Int64
            if let data = try? ipc.readDataNoFollow(at: metaURL),
               let meta = try? decoder.decode(ArtMetadata.self, from: data)
            {
                lastUsed = meta.lastUsedAt
            } else {
                lastUsed = 0
            }
            entries.append(ArtCacheEntry(key: key, sizeBytes: imgSize + metaSize, lastUsedAt: lastUsed))
        }

        let evictions = ArtCatalog.computeEvictions(entries: entries, maxBytes: ArtCatalog.maxCacheBytes)
        for key in evictions {
            _ = unlink(cacheDir.appendingPathComponent("\(key).jpg").path)
            _ = unlink(cacheDir.appendingPathComponent("\(key).json").path)
        }
    }

    private func downsampleImage(at url: URL, maxPixels: Int) -> CGImage? {
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else {
            return nil
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixels,
        ]
        return CGImageSourceCreateThumbnailAtIndex(src, 0, options as CFDictionary)
    }
}
