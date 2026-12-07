import SwiftUI

struct HomeView: View {
  @EnvironmentObject var model: WatchModel

  var body: some View {
    ScrollView {
      VStack(spacing: 10) {
        if let days = model.daysSober {
          Text("\(days)")
            .font(.system(size: 56, weight: .heavy, design: .rounded))
            .foregroundStyle(.tint)
          Text(days == 1 ? "day sober" : "days sober")
            .font(.headline)
          if model.checkedInToday {
            Label("Checked in today", systemImage: "checkmark.circle.fill")
              .font(.footnote)
              .foregroundStyle(.green)
          } else {
            Button("Sober today") { model.checkIn() }
              .buttonStyle(.borderedProminent)
          }
        } else {
          Text("Open Year One on your iPhone to connect your watch.")
            .font(.footnote)
            .multilineTextAlignment(.center)
        }
        NavigationLink {
          NotAloneView()
        } label: {
          Text("I'm having obsessive thoughts")
            .font(.footnote.weight(.semibold))
            .multilineTextAlignment(.center)
        }
        .buttonStyle(.bordered)
      }
      .padding(.vertical, 6)
    }
    .navigationTitle("Year One")
  }
}
