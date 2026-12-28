import Foundation
import LastLookCore
import RaycastSwiftMacros

@raycast func checkFiles(paths: [String], mode: String) async throws -> Report {
  try await check(paths: paths, mode: Mode(rawValue: mode) ?? .print)
}
