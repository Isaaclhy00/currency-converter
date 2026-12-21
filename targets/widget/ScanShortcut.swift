import AppIntents
import SwiftUI
import WidgetKit

enum WidgetLinks {
    /// Opens the app straight on the Scan tab with the default currencies from Settings.
    static let scanURL = URL(string: "trex://scan")!
}

/// Opens the Scan tab from a small widget, where plain links are not tappable.
@available(iOS 18.0, *)
struct OpenScanTabIntent: AppIntent {
    static var title: LocalizedStringResource = "Scan Prices"
    static var description = IntentDescription("Open T-REX on the camera scan tab.")
    static var isDiscoverable = false

    func perform() async throws -> some IntentResult & OpensIntent {
        .result(opensIntent: OpenURLIntent(WidgetLinks.scanURL))
    }
}

private struct ScanBadge: View {
    var body: some View {
        Image(systemName: "camera.fill")
            .font(.system(size: 11, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: 24, height: 24)
            .background(
                Circle().fill(Color(red: 82.0 / 255.0, green: 101.0 / 255.0, blue: 232.0 / 255.0))
            )
            .accessibilityLabel("Scan prices with the camera")
    }
}

/// Small camera button that opens the Scan tab.
struct ScanShortcutButton: View {
    @Environment(\.widgetFamily) private var family

    var body: some View {
        if family == .systemSmall {
            if #available(iOS 18.0, *) {
                Button(intent: OpenScanTabIntent()) {
                    ScanBadge()
                }
                .buttonStyle(.plain)
            }
        } else {
            Link(destination: WidgetLinks.scanURL) {
                ScanBadge()
            }
        }
    }
}
