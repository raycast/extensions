import CoreFoundation
import Foundation
import NetFS
import RaycastSwiftMacros

@raycast
func mountSMB(urlString: String, username: String) throws -> String {
  guard let url = CFURLCreateWithString(kCFAllocatorDefault, urlString as CFString, nil) else {
    throw NSError(domain: "NetworkShares", code: 64, userInfo: [NSLocalizedDescriptionKey: "Invalid SMB URL"])
  }

  var mountPoints: Unmanaged<CFArray>?
  let options = NSMutableDictionary()
  options[kNAUIOptionKey] = kNAUIOptionAllowUI

  let status = NetFSMountURLSync(url, nil, username as CFString, nil, options as CFMutableDictionary, nil, &mountPoints)
  guard status == 0 else {
    throw NSError(
      domain: "NetworkShares.NetFS",
      code: Int(status),
      userInfo: [NSLocalizedDescriptionKey: "macOS could not mount this SMB share (NetFS status \\(status))."]
    )
  }
  return "Mounted successfully"
}
