import Foundation
import WatchConnectivity

/// What the watch knows, sent from the iPhone app: first name, sober date (yyyy-MM-dd), the Contract's call person
/// (name and phone), and whether today's check-in is done. Kept on the watch so it works when the phone isn't near.
final class WatchModel: NSObject, ObservableObject, WCSessionDelegate {
  @Published var name: String = ""
  @Published var soberDate: String = ""
  @Published var personName: String = ""
  @Published var personPhone: String = ""
  @Published var checkedInDay: String = ""

  private let store = UserDefaults.standard

  override init() {
    super.init()
    load(store.dictionary(forKey: "context") ?? [:])
    checkedInDay = store.string(forKey: "checkedInDay") ?? checkedInDay
    if WCSession.isSupported() {
      WCSession.default.delegate = self
      WCSession.default.activate()
    }
  }

  static func dayString(_ date: Date = Date()) -> String {
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: date)
  }

  /// Days sober, counting today (the same count as the phone).
  var daysSober: Int? {
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    guard let start = f.date(from: soberDate) else { return nil }
    let cal = Calendar.current
    let days = cal.dateComponents([.day], from: cal.startOfDay(for: start), to: cal.startOfDay(for: Date())).day ?? 0
    return max(0, days + 1)
  }

  var checkedInToday: Bool { checkedInDay == WatchModel.dayString() }

  /// "Sober today": shown at once on the watch, and queued to the phone, which lays the brick (even if the phone
  /// app isn't open right now: it arrives the next time it is, the same day).
  func checkIn() {
    let today = WatchModel.dayString()
    checkedInDay = today
    store.set(today, forKey: "checkedInDay")
    guard WCSession.isSupported() else { return }
    WCSession.default.transferUserInfo(["type": "checkin", "day": today, "id": UUID().uuidString])
  }

  private func load(_ ctx: [String: Any]) {
    name = ctx["name"] as? String ?? name
    soberDate = ctx["soberDate"] as? String ?? soberDate
    personName = ctx["personName"] as? String ?? ""
    personPhone = ctx["personPhone"] as? String ?? ""
    if let c = ctx["checkedIn"] as? String, !c.isEmpty { checkedInDay = c }
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    store.set(applicationContext, forKey: "context")
    DispatchQueue.main.async { self.load(applicationContext) }
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    let ctx = session.receivedApplicationContext
    if !ctx.isEmpty {
      store.set(ctx, forKey: "context")
      DispatchQueue.main.async { self.load(ctx) }
    }
  }
}
