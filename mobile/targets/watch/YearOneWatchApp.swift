import SwiftUI

@main
struct YearOneWatchApp: App {
  @StateObject private var model = WatchModel()

  var body: some Scene {
    WindowGroup {
      NavigationStack {
        HomeView()
      }
      .environmentObject(model)
    }
  }
}
