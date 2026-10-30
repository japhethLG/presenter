// capture-window --display: the screen PowerPoint's slideshow plays on,
// unseen. A virtual screen (CoreGraphics' CGVirtualDisplay, which macOS has but
// doesn't document), 1920×1200 at one pixel a point, placed diagonally off the
// bottom-right corner of the real screens, and the pointer kept off it: put
// back at the real screen's edge as soon as it gets there.
//
// macOS keeps the screens' settings for each set of screens, and a new set
// starts from defaults (the laptop's "more space" back to its default, a
// projector no longer mirrored): the real screens' modes, places and mirroring
// are put back as they were, and kept for this set, so it happens once. A real
// screen added or taken away while it is there (a projector) would make
// another new set: it goes, macOS sets the real screens up as it kept them,
// and it comes back.
//
// Its place, as {"x","y","width","height"} in points from the main screen's
// top left, goes to stdout, a line each time it is placed. It is gone when
// this stops: stdin closed, or killed.
import CoreGraphics
import Foundation

/** A slideshow's window on it: a 16:9 slide 1920 wide, its title bar, black above and below, its menu bar. */
private let screenWidth: UInt32 = 1920, screenHeight: UInt32 = 1200
private let screenName = "Presenter Slideshow"

private func online() -> [CGDirectDisplayID] {
  var ids = [CGDirectDisplayID](repeating: 0, count: 16)
  var n: UInt32 = 0
  CGGetOnlineDisplayList(16, &ids, &n)
  return Array(ids.prefix(Int(n)))
}

/** A real screen as the user has it: its mode, place, and the screen it mirrors (kCGNullDirectDisplay: none). */
private struct Kept {
  let id: CGDirectDisplayID
  let mode: CGDisplayMode?
  let origin: CGPoint
  let mirrors: CGDirectDisplayID
}

private final class Stage {
  var display: CGVirtualDisplay?
  var kept: [Kept] = []
  /** The real screens it was made among: another set, and it is made again. */
  var among: Set<CGDirectDisplayID> = []
  var busy = false

  var id: CGDirectDisplayID? { display?.displayID }
  var real: [CGDirectDisplayID] { online().filter { $0 != id } }

  func make() {
    busy = true
    kept = real.map { Kept(id: $0, mode: CGDisplayCopyDisplayMode($0), origin: CGDisplayBounds($0).origin, mirrors: CGDisplayMirrorsDisplay($0)) }
    among = Set(kept.map(\.id))
    let descriptor = CGVirtualDisplayDescriptor()
    descriptor.queue = DispatchQueue.main
    descriptor.name = screenName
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
    self.display = display
    // at once, and again once macOS has settled the new set of screens
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { self.place() }
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
      self.place()
      self.tell()
      DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.busy = false }
    }
  }

  /** The real screens as kept, and this one off the corner of them that is farthest down and right. */
  func place() {
    guard let id else { return }
    var config: CGDisplayConfigRef?
    CGBeginDisplayConfiguration(&config)
    let here = kept.filter { CGDisplayIsOnline($0.id) != 0 }
    for k in here {
      if let mode = k.mode { CGConfigureDisplayWithDisplayMode(config, k.id, mode, nil) }
      if k.mirrors != kCGNullDirectDisplay {
        CGConfigureDisplayMirrorOfDisplay(config, k.id, k.mirrors)
      } else {
        CGConfigureDisplayOrigin(config, k.id, Int32(k.origin.x), Int32(k.origin.y))
      }
    }
    CGConfigureDisplayMirrorOfDisplay(config, id, kCGNullDirectDisplay)
    if let far = cornerScreen() { CGConfigureDisplayOrigin(config, id, Int32(far.maxX), Int32(far.maxY)) }
    // kept for this set of screens: the next time, macOS starts from it
    CGCompleteDisplayConfiguration(config, .permanently)
  }

  /** The real screen (as kept) whose bottom-right corner is farthest down and right. */
  func cornerScreen() -> CGRect? {
    kept.filter { $0.mirrors == kCGNullDirectDisplay }
      .map { CGRect(origin: $0.origin, size: CGSize(width: Double($0.mode?.width ?? 0), height: Double($0.mode?.height ?? 0))) }
      .max { $0.maxX + $0.maxY < $1.maxX + $1.maxY }
  }

  func tell() {
    guard let id else { return }
    let b = CGDisplayBounds(id)
    print("{\"x\":\(Int(b.minX)),\"y\":\(Int(b.minY)),\"width\":\(Int(b.width)),\"height\":\(Int(b.height))}")
    fflush(stdout)
  }

  /** Screens changed: another set of real ones, and it goes while macOS sets them up as it kept them, then comes back. */
  func changed() {
    if busy { return }
    if Set(real) == among {
      // the user changed a real screen (its mode, its place): kept as it is now, and this one off its corner again
      kept = real.map { Kept(id: $0, mode: CGDisplayCopyDisplayMode($0), origin: CGDisplayBounds($0).origin, mirrors: CGDisplayMirrorsDisplay($0)) }
      guard let id, let far = cornerScreen(), CGDisplayBounds(id).origin != CGPoint(x: far.maxX, y: far.maxY) else { return }
      busy = true
      place()
      tell()
      DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.busy = false }
      return
    }
    busy = true
    display = nil
    DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { self.make() }
  }

  /** The pointer on it (it touches the real screens at a corner, which the pointer can cross): back at the real screen's edge. */
  func keepPointerOff() {
    guard let id, let event = CGEvent(source: nil) else { return }
    let at = event.location
    let mine = CGDisplayBounds(id)
    guard mine.contains(at), let far = cornerScreen() else { return }
    CGWarpMouseCursorPosition(CGPoint(x: min(at.x, far.maxX - 1), y: min(at.y, far.maxY - 1)))
    // the pointer follows the mouse again at once (a warp holds it still a moment)
    CGAssociateMouseAndMouseCursorPosition(1)
  }
}

private let stage = Stage()

func slideshowDisplay() -> Never {
  // a warp holds the pointer still a quarter second by default: not at all here, or the corner stutters
  CGEventSource(stateID: .combinedSessionState)?.localEventsSuppressionInterval = 0
  stage.make()
  let callback: CGDisplayReconfigurationCallBack = { _, flags, _ in
    if flags.contains(.beginConfigurationFlag) { return }
    DispatchQueue.main.async { stage.changed() }
  }
  CGDisplayRegisterReconfigurationCallback(callback, nil)
  let pointer = DispatchSource.makeTimerSource(queue: .main)
  pointer.schedule(deadline: .now(), repeating: .milliseconds(8))
  pointer.setEventHandler { stage.keepPointerOff() }
  pointer.resume()
  DispatchQueue.global().async {
    while FileHandle.standardInput.availableData.count > 0 {}
    exit(0)
  }
  dispatchMain()
}
