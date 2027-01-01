import Foundation

struct RerackError: LocalizedError {
    let message: String
    let code: Int

    init(_ message: String, code: Int = 2) {
        self.message = message
        self.code = code
    }

    var errorDescription: String? { message }
}

public struct CommandResult: Codable {
    public let code: Int
    public let output: String
    public let error: String

    init(code: Int = 0, output: String = "", error: String = "") {
        self.code = code
        self.output = output
        self.error = error
    }
}

func encodeJSON<T: Encodable>(_ value: T) throws -> String {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
    return String(decoding: try encoder.encode(value), as: UTF8.self)
}
