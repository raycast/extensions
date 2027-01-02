import Foundation

public enum ArtSourceKind: String, Codable, Equatable, Sendable {
    case local
    case artic
    case met
    case fallback

    public static func shouldRevealTheme(ready: String?, selected: String, showing: ArtSourceKind?) -> Bool {
        guard let ready, !ready.isEmpty, ready == selected else { return false }
        return showing == nil || showing == .fallback || showing == .local
    }
}

public struct ArtMetadata: Codable, Equatable, Sendable {
    public var id: String
    public var source: ArtSourceKind
    public var title: String
    public var artist: String
    public var date: String
    public var sourceUrl: String
    public var lastUsedAt: Int64

    public init(
        id: String,
        source: ArtSourceKind,
        title: String,
        artist: String,
        date: String,
        sourceUrl: String,
        lastUsedAt: Int64 = 0
    ) {
        self.id = id
        self.source = source
        self.title = title
        self.artist = artist
        self.date = date
        self.sourceUrl = sourceUrl
        self.lastUsedAt = lastUsedAt
    }

    public var cacheKey: String {
        "\(source.rawValue)-\(id)"
    }

    public var captionLine: String {
        let parts = [title, artist, date].map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        return parts.joined(separator: " — ")
    }
}

public struct ArtCacheEntry: Equatable, Sendable {
    public let key: String
    public let sizeBytes: Int64
    public let lastUsedAt: Int64

    public init(key: String, sizeBytes: Int64, lastUsedAt: Int64) {
        self.key = key
        self.sizeBytes = sizeBytes
        self.lastUsedAt = lastUsedAt
    }
}

public struct MuseumSeed: Equatable, Sendable {
    public let source: ArtSourceKind
    public let id: String
    public let endpoint: String
}

public enum ArtCatalog {
    public static let maxCacheBytes: Int64 = 250 * 1024 * 1024
    public static let maxDownloadBytes: Int64 = 20 * 1024 * 1024
    public static let downloadTimeoutSec: TimeInterval = 10.0

    public static let supportedLocalExtensions: Set<String> = ["jpg", "jpeg", "png", "heic"]

    public static let museumSeeds: [MuseumSeed] = [
        MuseumSeed(source: .artic, id: "27992", endpoint: "https://api.artic.edu/api/v1/artworks/27992"),
        MuseumSeed(source: .met, id: "436535", endpoint: "https://collectionapi.metmuseum.org/public/collection/v1/objects/436535"),
    ]

    public static let articSearchURL = "https://api.artic.edu/api/v1/artworks/search?q=landscape&limit=25"
    public static let metSearchBaseURL = "https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&q="

    public static func isAllowedMuseumImageURL(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https" else {
            return false
        }
        guard let host = url.host?.lowercased(), !host.isEmpty else {
            return false
        }
        if host == "artic.edu" || host.hasSuffix(".artic.edu") {
            return true
        }
        if host == "metmuseum.org" || host.hasSuffix(".metmuseum.org") {
            return true
        }
        return false
    }

    public static func isSupportedLocalFilename(_ filename: String) -> Bool {
        let ext = (filename as NSString).pathExtension.lowercased()
        return supportedLocalExtensions.contains(ext)
    }

    public static func computeEvictions(entries: [ArtCacheEntry], maxBytes: Int64 = maxCacheBytes) -> [String] {
        var total = entries.reduce(Int64(0)) { $0 + max(0, $1.sizeBytes) }
        guard total > maxBytes else {
            return []
        }
        // Sort oldest lastUsedAt first, tie-break by key for determinism
        let sorted = entries.sorted { lhs, rhs in
            if lhs.lastUsedAt != rhs.lastUsedAt {
                return lhs.lastUsedAt < rhs.lastUsedAt
            }
            return lhs.key < rhs.key
        }
        var toEvict: [String] = []
        for entry in sorted {
            if total <= maxBytes {
                break
            }
            toEvict.append(entry.key)
            total -= max(0, entry.sizeBytes)
        }
        return toEvict
    }
}

/// Alternates local and museum pools when both are available, and shuffles without immediate repeats.
public struct ArtPoolScheduler: Sendable {
    private var localPool: [String] = []
    private var museumPool: [String] = []
    private var localQueue: [String] = []
    private var museumQueue: [String] = []
    private var preferLocalNext: Bool = true
    public private(set) var lastSelectedId: String? = nil

    public init() {}

    public mutating func updatePools(local: [String], museum: [String]) {
        let uniqueLocal = Array(NSOrderedSet(array: local)) as? [String] ?? local
        let uniqueMuseum = Array(NSOrderedSet(array: museum)) as? [String] ?? museum
        if uniqueLocal != localPool {
            localPool = uniqueLocal
            localQueue.removeAll(where: { !uniqueLocal.contains($0) })
        }
        if uniqueMuseum != museumPool {
            museumPool = uniqueMuseum
            museumQueue.removeAll(where: { !uniqueMuseum.contains($0) })
        }
    }

    public mutating func nextId(using rng: inout some RandomNumberGenerator) -> String? {
        let hasLocal = !localPool.isEmpty
        let hasMuseum = !museumPool.isEmpty

        if !hasLocal && !hasMuseum {
            return nil
        }

        let pickLocal: Bool
        if hasLocal && hasMuseum {
            pickLocal = preferLocalNext
            preferLocalNext.toggle()
        } else {
            pickLocal = hasLocal
        }

        let chosen: String?
        if pickLocal {
            chosen = draw(from: &localQueue, source: localPool, rng: &rng)
        } else {
            chosen = draw(from: &museumQueue, source: museumPool, rng: &rng)
        }
        lastSelectedId = chosen
        return chosen
    }

    private func draw(
        from queue: inout [String],
        source: [String],
        rng: inout some RandomNumberGenerator
    ) -> String? {
        guard !source.isEmpty else { return nil }
        if queue.isEmpty {
            var shuffled = source
            shuffled.shuffle(using: &rng)
            if shuffled.count > 1, let last = lastSelectedId, shuffled.first == last {
                shuffled.swapAt(0, shuffled.count - 1)
            }
            queue = shuffled
        }
        return queue.removeFirst()
    }
}
