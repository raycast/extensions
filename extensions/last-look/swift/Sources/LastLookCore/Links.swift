import Foundation

enum LinkResult: Sendable {
  case opens
  case blocked(String)
  case fails(String)
}

/// Printed addresses often leave out https://. One inside a query doesn't count as the link's own.
func webURL(_ link: String) -> URL? {
  let hasScheme = link.range(of: "^https?://", options: [.regularExpression, .caseInsensitive]) != nil
  return URL(string: hasScheme ? link : "https://" + link)
}

func openLink(_ link: String) async -> LinkResult {
  guard let url = webURL(link) else { return .fails("not a valid address") }
  let config = URLSessionConfiguration.ephemeral
  config.timeoutIntervalForRequest = 6
  config.timeoutIntervalForResource = 7
  let session = URLSession(configuration: config)
  defer { session.finishTasksAndInvalidate() }
  var request = URLRequest(url: url)
  request.setValue("Mozilla/5.0 (Macintosh)", forHTTPHeaderField: "User-Agent")
  do {
    // Only the reply line matters, so the page itself is never downloaded.
    let (bytes, response) = try await session.bytes(for: request)
    bytes.task.cancel()
    let status = (response as? HTTPURLResponse)?.statusCode ?? 200
    switch status {
    case ..<400: return .opens
    case 401, 403, 405, 429, 999: return .blocked("the site turns away automatic checks (\(status))")
    default: return .fails("the site answered with error \(status)")
    }
  } catch let error as URLError
    where [.notConnectedToInternet, .networkConnectionLost, .dataNotAllowed].contains(error.code)
  {
    return .blocked("this Mac is offline")
  } catch {
    return .fails(error.localizedDescription)
  }
}
