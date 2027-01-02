import Vision
import XCTest

/// Adds the VR page to the Home Screen from Safari's Share menu, and opens it from there. See scripts/home-screen.ts
final class HomeScreen: XCTestCase {
  let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  let out = ProcessInfo.processInfo.environment["OUT"] ?? NSTemporaryDirectory()
  let url = ProcessInfo.processInfo.environment["VR_PAGE"] ?? ""

  override func setUp() {
    continueAfterFailure = false
  }

  func testAdding() throws {
    XCUIDevice.shared.system.open(try XCTUnwrap(URL(string: url)))
    XCTAssert(safari.wait(for: .runningForeground, timeout: 60))
    XCTAssertNotNil(place(of: "Tap to start", within: 90), "The page never loaded")
    picture("1-page")
    // Where Share is depends on the version of iOS
    if let share = find(["ShareButton", "Share"], within: 2) {
      share.tap()
    } else {
      try XCTUnwrap(find(["MoreMenuButton", "PageFormatMenuButton", "Page Menu"], within: 10), "No menu").tap()
      try XCTUnwrap(find(["ShareButton", "Share"], within: 10), "No Share").tap()
    }
    // By being in the list, as pages can have the same words in them
    let add = safari.cells["Add to Home Screen"].firstMatch
    if !add.waitForExistence(timeout: 5) { find(["View More"], within: 5)?.tap() }
    if !add.waitForExistence(timeout: 5) { safari.swipeUp() }
    XCTAssert(add.waitForExistence(timeout: 10), "No Add to Home Screen")
    add.tap()
    let button = safari.buttons["Add"].firstMatch
    XCTAssert(button.waitForExistence(timeout: 30), "No Add")
    XCTAssert(button.wait(for: \.isEnabled, toEqual: true, timeout: 30), "Add can't be pressed")
    picture("2-adding")
    button.tap()
    let icon = springboard.icons["Stash VR"]
    XCTAssert(icon.waitForExistence(timeout: 30), "It isn't there as Stash VR")
    sleep(1)
    picture("3-home-screen")
  }

  /// Needs the one before, which goes first by its name
  func testOpening() throws {
    springboard.activate()
    let icon = springboard.icons["Stash VR"]
    XCTAssert(icon.waitForExistence(timeout: 30), "It isn't there as Stash VR")
    // For a while after iOS starts for the first time, it never answers what an app asks it before loading its page, so
    // that stays white. Nothing's asked of the app itself, as that never ends while a video's playing: it's read off the
    // screen instead
    var start: CGVector?
    for _ in 1...10 where start == nil {
      icon.tap()
      start = place(of: "Tap to start", within: 20)
      if start == nil {
        picture("4-not-opened")
        XCUIApplication(bundleIdentifier: "com.apple.webapp").terminate()
        springboard.activate()
      }
    }
    let middle = try XCTUnwrap(start, "It never opened")
    picture("4-opened")
    try checkStatusBar()
    springboard.coordinate(withNormalizedOffset: middle).tap()
    if let allow = place(of: "Allow", within: 10) { springboard.coordinate(withNormalizedOffset: allow).tap() }
    sleep(4)
    picture("5-cardboard-mode")
    try checkStatusBar()
  }

  private func find(_ names: [String], within seconds: TimeInterval) -> XCUIElement? {
    let named = NSPredicate(format: "label IN %@ OR identifier IN %@", names, names)
    let found = safari.descendants(matching: .any).matching(named).firstMatch
    return found.waitForExistence(timeout: seconds) ? found : nil
  }

  private func picture(_ name: String) {
    let file = URL(fileURLWithPath: out).appendingPathComponent("\(name).png")
    XCTAssertNoThrow(try XCUIScreen.main.screenshot().pngRepresentation.write(to: file))
  }

  /// The middle of some words on the screen, as parts of its width and height
  private func place(of words: String, within seconds: TimeInterval) -> CGVector? {
    let giveUp = Date(timeIntervalSinceNow: seconds)
    repeat {
      let request = VNRecognizeTextRequest()
      if let image = XCUIScreen.main.screenshot().image.cgImage {
        do { try VNImageRequestHandler(cgImage: image).perform([request]) } catch { XCTFail("Can't read the screen: \(error)") }
      }
      if let found = request.results?.first(where: { $0.topCandidates(1).first?.string == words }) {
        // It counts up from the bottom
        return CGVector(dx: found.boundingBox.midX, dy: 1 - found.boundingBox.midY)
      }
      usleep(500_000)
    } while Date() < giveUp
    return nil
  }

  /// That what's behind the time and the battery is black, which it is between them and the screen's edge
  private func checkStatusBar() throws {
    let image = try XCTUnwrap(XCUIScreen.main.screenshot().image.cgImage)
    let corner = try XCTUnwrap(image.cropping(to: CGRect(x: 10, y: image.height / 20, width: 1, height: 1)))
    var colour = [UInt8](repeating: 255, count: 4)
    let space = CGColorSpaceCreateDeviceRGB()
    let into = CGContext(
      data: &colour, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: space,
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    into?.draw(corner, in: CGRect(x: 0, y: 0, width: 1, height: 1))
    XCTAssert(colour[0..<3].allSatisfy { $0 < 4 }, "The status bar isn't black, but \(colour[0..<3])")
  }
}
