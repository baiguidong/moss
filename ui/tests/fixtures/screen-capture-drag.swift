import AppKit
import CoreGraphics

// Opt-in native input test. Do not post anything if another application's
// window can receive the press, or if Accessibility has not been granted.
_ = NSApplication.shared
guard CommandLine.arguments.count == 2, CGPreflightPostEventAccess(),
      let pid = Int32(CommandLine.arguments[1]),
      let point = CGEvent(source: nil)?.location else { exit(2) }
let start = CGPoint(x: 620, y: 390)
let end = CGPoint(x: 100, y: 64)
let position = NSPoint(x: start.x, y: CGDisplayBounds(CGMainDisplayID()).height - start.y)
_ = NSWindow.windowNumber(at: position, belowWindowWithWindowNumber: 0)
_ = CGWindowListCopyWindowInfo(.optionIncludingWindow, 0)
print("ready")
fflush(stdout)
guard readLine() == "drag" else { exit(4) }
let initial = NSWindow.windowNumber(at: position, belowWindowWithWindowNumber: 0)
guard let info = CGWindowListCopyWindowInfo(.optionAll, kCGNullWindowID) as? [[String: Any]] else { exit(3) }
let allowed = info.filter { $0[kCGWindowOwnerPID as String] as? Int32 == pid }
  .compactMap { $0[kCGWindowNumber as String] as? Int }
func mouse(_ type: CGEventType, _ location: CGPoint) {
  let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: location, mouseButton: .left)
  event?.post(tap: .cghidEventTap)
}
let window = NSWindow.windowNumber(at: position, belowWindowWithWindowNumber: 0)
guard allowed.contains(window) else { exit(3) }
mouse(.mouseMoved, start)
mouse(.leftMouseDown, start)
usleep(8000)
mouse(.leftMouseDragged, end)
usleep(8000)
mouse(.leftMouseUp, end)
mouse(.mouseMoved, point)
print(initial, window)
