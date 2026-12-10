import Foundation

enum MCPTransport {
    static let endpoints = ["http://localhost:8267/mcp", "http://127.0.0.1:8267/mcp", "http://[::1]:8267/mcp"]
    static let headerNames: Set<String> = ["content-type", "accept", "mcp-session-id", "mcp-protocol-version"]
    static let responseLimit = 5 * 1024 * 1024

    static func request(_ body: [String: Any]) throws -> URLRequest {
        guard body.count == 4, let endpoint = body["url"] as? String, endpoints.contains(endpoint),
              let url = URL(string: endpoint), body["method"] as? String == "POST",
              let headers = body["headers"] as? [String: String], headers.count <= headerNames.count,
              let payload = body["body"] as? String, payload.utf8.count <= 1024 * 1024 else {
            throw ViewerError.invalid("Expected a POST to the local Raycast MCP endpoint with at most 1 MiB of data.")
        }
        var request = URLRequest(url: url, timeoutInterval: 15)
        request.httpMethod = "POST"
        var seen = Set<String>()
        for (name, value) in headers {
            guard headerNames.contains(name.lowercased()), seen.insert(name.lowercased()).inserted,
                  value.utf8.count <= 8192, value.utf8.allSatisfy({ (32...126).contains($0) }) else {
                throw ViewerError.invalid("Invalid MCP request header.")
            }
            request.setValue(value, forHTTPHeaderField: name)
        }
        let data = Data(payload.utf8)
        guard let rpc = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              rpc["jsonrpc"] as? String == "2.0", let method = rpc["method"] as? String, !method.isEmpty else {
            throw ViewerError.invalid("Expected a JSON-RPC 2.0 request.")
        }
        request.httpBody = data
        return request
    }

    private final class NoRedirects: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                        completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    static func send(_ request: URLRequest) async throws -> (Int, String, String) {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        config.timeoutIntervalForResource = 15
        let session = URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let (bytes, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse, !(300..<400).contains(http.statusCode) else {
            throw ViewerError.invalid("Invalid MCP response or redirect.")
        }
        let tooLarge = ViewerError.invalid("MCP response exceeds 5 MiB.")
        guard response.expectedContentLength <= responseLimit else { throw tooLarge }
        var data = Data()
        for try await byte in bytes {
            guard data.count < responseLimit else { throw tooLarge }
            data.append(byte)
        }
        return (http.statusCode, http.value(forHTTPHeaderField: "Mcp-Session-Id") ?? "", String(decoding: data, as: UTF8.self))
    }
}
