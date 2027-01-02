import Foundation
import RaycastSwiftMacros
import RerackCore

@raycast func runRerack(args: [String]) throws -> String {
    let data = try JSONEncoder().encode(Rerack.run(args))
    return String(decoding: data, as: UTF8.self)
}
