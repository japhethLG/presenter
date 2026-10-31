// capture-window: pictures of one app's window, for the companion
// (capture.js), with ScreenCaptureKit, without the pointer: wherever the
// operator's mouse is, it isn't in them.
//
//   capture-window <bundle id> <window title> [width height fps]
//
// It finds the window (it may appear a moment after it is asked for), and
// writes each picture of it to stdout as a 4-byte big-endian length, then a
// JPEG, width×height (1920×1080), of the slide in it (16:9, centred below
// its title bar). Covered windows are captured all the same.
// It stops when stdin closes (the companion went away) or it is killed.
//
//   capture-window --display
//
// makes the screen the slideshow plays on, unseen (display.swift).
// Built by tools/build-capture.sh.
import CoreGraphics
import CoreMedia
import Foundation
import ImageIO
import ScreenCaptureKit
import UniformTypeIdentifiers
import VideoToolbox

let args = CommandLine.arguments
if args.count == 2 && args[1] == "--display" { slideshowDisplay() }
guard args.count >= 3 else {
  FileHandle.standardError.write("usage: capture-window <bundle id> <window title> [width height fps] | --display\n".data(using: .utf8)!)
  exit(2)
}
let bundle = args[1], title = args[2]
let width = args.count > 3 ? Int(args[3]) ?? 1920 : 1920
let height = args.count > 4 ? Int(args[4]) ?? 1080 : 1080
let fps = args.count > 5 ? Int32(args[5]) ?? 30 : 30
/** A window's title bar, in points. */
let titleBar: CGFloat = 28

func fail(_ message: String) -> Never {
  FileHandle.standardError.write("\(message)\n".data(using: .utf8)!)
  exit(1)
}

final class Output: NSObject, SCStreamOutput, SCStreamDelegate {
  let out = FileHandle.standardOutput
  func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, sample.isValid, let pixels = sample.imageBuffer else { return }
    // only pictures with something new in them
    if let info = (CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]])?.first,
      let raw = info[.status] as? Int, SCFrameStatus(rawValue: raw) != .complete
    {
      return
    }
    var whole: CGImage?
    VTCreateCGImageFromCVPixelBuffer(pixels, options: nil, imageOut: &whole)
    // a pixel off each edge, where the scaling leaves a line
    guard let image = whole?.cropping(to: CGRect(x: 1, y: 1, width: width, height: height)) else { return }
    let data = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) else { return }
    CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
    guard CGImageDestinationFinalize(dest) else { return }
    var length = UInt32(data.length).bigEndian
    out.write(Data(bytes: &length, count: 4) + (data as Data))
  }
  func stream(_ stream: SCStream, didStopWithError error: Error) {
    fail("capture stopped: \(error.localizedDescription)")
  }
}

// a command-line tool's connection to the window server, which ScreenCaptureKit needs and doesn't make
_ = CGMainDisplayID()

let output = Output()
var stream: SCStream?

Task {
  var window: SCWindow?
  // it appears a moment after the slideshow starts
  for _ in 0..<50 {
    do {
      let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
      window = content.windows.first { $0.owningApplication?.bundleIdentifier == bundle && $0.title == title }
    } catch {
      fail("the screen can't be recorded: \(error.localizedDescription) (is the app allowed to record the screen?)")
    }
    if window != nil { break }
    try? await Task.sleep(nanoseconds: 100_000_000)
  }
  guard let window else { fail("no window titled \"\(title)\" (is the app allowed to record the screen?)") }
  let config = SCStreamConfiguration()
  config.width = width + 2
  config.height = height + 2
  config.showsCursor = false
  config.minimumFrameInterval = CMTime(value: 1, timescale: fps)
  config.queueDepth = 4
  config.pixelFormat = kCVPixelFormatType_32BGRA
  // the slide, in the window's points from its top left: PowerPoint centres it, as wide as the window, in what
  // is below the title bar, which is a little taller (black above and below it, where the window's corners
  // round); a few points in from each side, past the window's edge and a point or two PowerPoint may place it off
  let w = window.frame.width, h = window.frame.height
  let inset: CGFloat = 4
  let sw = w - 2 * inset, sh = sw * CGFloat(height) / CGFloat(width)
  config.sourceRect = CGRect(x: inset, y: titleBar + max(0, (h - titleBar - sh) / 2), width: sw, height: min(sh, h - titleBar))
  let s = SCStream(filter: SCContentFilter(desktopIndependentWindow: window), configuration: config, delegate: output)
  do {
    try s.addStreamOutput(output, type: .screen, sampleHandlerQueue: DispatchQueue(label: "frames"))
    try await s.startCapture()
  } catch {
    fail("capture couldn't start: \(error.localizedDescription)")
  }
  stream = s
}

// stdin closed: the companion is gone
DispatchQueue.global().async {
  while FileHandle.standardInput.availableData.count > 0 {}
  exit(0)
}
dispatchMain()
