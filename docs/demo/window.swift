// 題名が引数と同じ窓の ID を出す（screencapture -l で、その窓だけを撮るため）
import CoreGraphics
import Foundation
let want = CommandLine.arguments.dropFirst().first ?? ""
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
for w in list {
  guard (w[kCGWindowName as String] as? String) == want, let id = w[kCGWindowNumber as String] as? Int else { continue }
  print(id)
  exit(0)
}
exit(1)
