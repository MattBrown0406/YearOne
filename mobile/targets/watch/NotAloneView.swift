import SwiftUI
import WatchKit

/// Not Alone, on the wrist: one minute of guided breathing (in for 4, out for 6, with a tap at each change), then a
/// call to your person, or 988, or 911.
struct NotAloneView: View {
  @EnvironmentObject var model: WatchModel
  @State private var breathingIn = true
  @State private var secondsLeft = 60
  @State private var timer: Timer?

  var body: some View {
    ScrollView {
      VStack(spacing: 10) {
        Text("Not Alone").font(.headline)
        ZStack {
          Circle()
            .fill(.tint.opacity(0.35))
            .frame(width: 90, height: 90)
            .scaleEffect(breathingIn ? 1.0 : 0.55)
            .animation(.easeInOut(duration: breathingIn ? 4 : 6), value: breathingIn)
          Text(secondsLeft > 0 ? (breathingIn ? "In" : "Out") : "Still here")
            .font(.headline)
        }
        .frame(height: 100)
        Text(secondsLeft > 0 ? "\(secondsLeft)s" : "It rises, peaks and passes.")
          .font(.footnote)
          .foregroundStyle(.secondary)
          .multilineTextAlignment(.center)
        if !model.personName.isEmpty && !model.personPhone.isEmpty {
          Button("Call \(model.personName)") { call(model.personPhone) }
            .buttonStyle(.borderedProminent)
        }
        Button("Call or text 988") { call("988") }
          .buttonStyle(.bordered)
        Button("Call 911") { call("911") }
          .buttonStyle(.bordered)
      }
    }
    .onAppear(perform: start)
    .onDisappear { timer?.invalidate() }
  }

  private func start() {
    breathingIn = true
    secondsLeft = 60
    WKInterfaceDevice.current().play(.start)
    var phase = 0
    timer?.invalidate()
    timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { t in
      secondsLeft -= 1
      phase += 1
      if (breathingIn && phase >= 4) || (!breathingIn && phase >= 6) {
        phase = 0
        breathingIn.toggle()
        WKInterfaceDevice.current().play(breathingIn ? .start : .stop)
      }
      if secondsLeft <= 0 {
        t.invalidate()
        WKInterfaceDevice.current().play(.success)
      }
    }
  }

  private func call(_ number: String) {
    let digits = number.filter { "0123456789+".contains($0) }
    if let url = URL(string: "tel:\(digits)") { WKApplication.shared().openSystemURL(url) }
  }
}
