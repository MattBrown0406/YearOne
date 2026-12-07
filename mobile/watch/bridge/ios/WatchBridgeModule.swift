import ExpoModulesCore
import WatchConnectivity

/// Phone side of the Apple Watch app. `update` sends the latest day count and Contract person to the watch (only the
/// most recent context is kept, so it's cheap to call often). Check-ins tapped on the watch arrive as messages, which
/// are queued until the app reads them with `pending()`, and announced with an `onWatchMessage` event.
public class WatchBridgeModule: Module {
  private let link = WatchLink()

  public func definition() -> ModuleDefinition {
    Name("WatchBridge")
    Events("onWatchMessage")

    OnCreate {
      self.link.onMessage = { [weak self] in self?.sendEvent("onWatchMessage", [:]) }
      self.link.activate()
    }

    Function("isSupported") { () -> Bool in
      return WCSession.isSupported()
    }

    Function("update") { (context: [String: Any]) in
      self.link.update(context)
    }

    Function("pending") { () -> [[String: Any]] in
      return self.link.drain()
    }
  }
}

final class WatchLink: NSObject, WCSessionDelegate {
  var onMessage: (() -> Void)?
  private var queue: [[String: Any]] = []
  private var lastContext: [String: Any]?
  private let lock = NSLock()

  func activate() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    session.delegate = self
    session.activate()
  }

  func update(_ context: [String: Any]) {
    lock.lock(); lastContext = context; lock.unlock()
    send()
  }

  private func send() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return }
    lock.lock(); let ctx = lastContext; lock.unlock()
    if let ctx = ctx { try? session.updateApplicationContext(ctx) }
  }

  private func deliver(_ message: [String: Any]) {
    lock.lock(); queue.append(message); lock.unlock()
    onMessage?()
  }

  func drain() -> [[String: Any]] {
    lock.lock(); let out = queue; queue = []; lock.unlock()
    return out
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    if activationState == .activated { send() }
  }
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
  func sessionWatchStateDidChange(_ session: WCSession) { send() }
  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { deliver(message) }
  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) { deliver(userInfo) }
}
