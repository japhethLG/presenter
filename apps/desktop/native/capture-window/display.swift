// capture-window --display: the screen PowerPoint's slideshow plays on,
// unseen. A virtual screen (CoreGraphics' CGVirtualDisplay, which macOS has but
// doesn't document), 1920×1200 at one pixel a point, placed diagonally off the
// bottom-right corner of the real screens: it touches them at a corner alone,
// so the mouse doesn't cross onto it, and nothing on it is seen.
//
// macOS keeps the screens' settings for each set of screens, and a new set
// starts from defaults (the laptop's "more space" back to its default, a
// projector moved): the real screens' modes and places are put back as they
// were, and kept for this set, so it happens once. The screen's place, as
// {"x","y","width","height"} in points from the main screen's top left, goes
// to stdout, a line each time it is placed (again when screens come and go).
// It is gone when this stops: stdin closed, or killed.
import CoreGraphics
import Foundation

/** A slideshow's window on it: a 16:9 slide 1920 wide, its title bar, black above and below, its menu bar. */
private let screenWidth: UInt32 = 1920, screenHeight: UInt32 = 1200

private func online() -> [CGDirectDisplayID] {
  var ids = [CGDirectDisplayID](repeating: 0, count: 16)
  var n: UInt32 = 0
  CGGetOnlineDisplayList(16, &ids, &n)
  return Array(ids.prefix(Int(n)))
}

/** A real screen as the user has it: its mode and place. */
private struct Kept {
  let id: CGDirectDisplayID
  let mode: CGDisplayMode?
  let origin: CGPoint
}

/** Its place, written for the companion. */
private func tell(_ id: CGDirectDisplayID) {
  let b = CGDisplayBounds(id)
  print("{\"x\":\(Int(b.minX)),\"y\":\(Int(b.minY)),\"width\":\(Int(b.width)),\"height\":\(Int(b.height))}")
  fflush(stdout)
}

func slideshowDisplay() -> Never {
  var kept = online().map { Kept(id: $0, mode: CGDisplayCopyDisplayMode($0), origin: CGDisplayBounds($0).origin) }

  let descriptor = CGVirtualDisplayDescriptor()
  descriptor.queue = DispatchQueue.main
  descriptor.name = "Presenter Slideshow"
  descriptor.maxPixelsWide = screenWidth
  descriptor.maxPixelsHigh = screenHeight
  descriptor.sizeInMillimeters = CGSize(width: 518, height: 324)
  // the same each time: macOS knows it again, and the settings it kept for it
  descriptor.vendorID = 0x5072
  descriptor.productID = 0x5053
  descriptor.serialNum = 1
  descriptor.terminationHandler = { _, _ in exit(0) }
  guard let display = CGVirtualDisplay(descriptor: descriptor) else { fail("no virtual screen could be made") }
  let settings = CGVirtualDisplaySettings()
  settings.hiDPI = 0
  settings.modes = [CGVirtualDisplayMode(width: screenWidth, height: screenHeight, refreshRate: 60)]
  guard display.apply(settings) else { fail("the virtual screen couldn't be set up") }
  let id = display.displayID

  /** The real screens as kept (`restore`), and this one off the corner of them that is farthest down and right. */
  func place(restore: Bool) {
    var config: CGDisplayConfigRef?
    CGBeginDisplayConfiguration(&config)
    let real = kept.filter { $0.id != id && CGDisplayIsOnline($0.id) != 0 }
    if restore {
      for k in real {
        if let mode = k.mode { CGConfigureDisplayWithDisplayMode(config, k.id, mode, nil) }
        CGConfigureDisplayOrigin(config, k.id, Int32(k.origin.x), Int32(k.origin.y))
      }
    }
    let rects = restore ? real.map { CGRect(origin: $0.origin, size: CGSize(width: Double($0.mode?.width ?? 0), height: Double($0.mode?.height ?? 0))) } : online().filter { $0 != id }.map { CGDisplayBounds($0) }
    if let far = rects.max(by: { $0.maxX + $0.maxY < $1.maxX + $1.maxY }) {
      CGConfigureDisplayOrigin(config, id, Int32(far.maxX), Int32(far.maxY))
    }
    // kept for this set of screens: the next time, macOS starts from it
    CGCompleteDisplayConfiguration(config, .permanently)
  }

  // at once, and again once macOS has settled the new set of screens
  DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { place(restore: true) }
  DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
    place(restore: true)
    tell(id)
    // a screen added or taken away later (a projector): this one off the corner again, the others as macOS has them
    var settling = false
    let changed: CGDisplayReconfigurationCallBack = { _, flags, _ in
      if flags.contains(.beginConfigurationFlag) { return }
      NotificationCenter.default.post(name: .init("screens"), object: nil)
    }
    CGDisplayRegisterReconfigurationCallback(changed, nil)
    NotificationCenter.default.addObserver(forName: .init("screens"), object: nil, queue: .main) { _ in
      if settling { return }
      settling = true
      DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
        kept = online().map { Kept(id: $0, mode: CGDisplayCopyDisplayMode($0), origin: CGDisplayBounds($0).origin) }
        place(restore: false)
        tell(id)
        // its own placing calls this again: not answered
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { settling = false }
      }
    }
  }

  DispatchQueue.global().async {
    while FileHandle.standardInput.availableData.count > 0 {}
    exit(0)
  }
  _ = display
  dispatchMain()
}
