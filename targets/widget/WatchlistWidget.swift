import SwiftUI
import WidgetKit
import AppIntents

struct WatchlistEntry: TimelineEntry {
    let date: Date
    let configuration: ConfigureWatchlistIntent
    let snapshot: WidgetRatesSnapshot
}

struct WatchlistProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> WatchlistEntry {
        WatchlistEntry(
            date: Date(),
            configuration: ConfigureWatchlistIntent(),
            snapshot: .empty
        )
    }

    func snapshot(for configuration: ConfigureWatchlistIntent, in context: Context) async -> WatchlistEntry {
        let targets = Array((configuration.targetCurrencies ?? CurrencyEntity.watchlistDefaults).prefix(6))
        let snapshot = await WidgetDataStore.refresh(
            base: (configuration.baseCurrency ?? .usd).code,
            quotes: targets.map(\.code),
            range: .sevenDays
        )
        return WatchlistEntry(date: Date(), configuration: configuration, snapshot: snapshot)
    }

    func timeline(for configuration: ConfigureWatchlistIntent, in context: Context) async -> Timeline<WatchlistEntry> {
        let targets = Array((configuration.targetCurrencies ?? CurrencyEntity.watchlistDefaults).prefix(6))
        let snapshot = await WidgetDataStore.refresh(
            base: (configuration.baseCurrency ?? .usd).code,
            quotes: targets.map(\.code),
            range: .sevenDays
        )
        let entry = WatchlistEntry(date: Date(), configuration: configuration, snapshot: snapshot)
        return Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(60 * 60)))
    }
}

struct WatchlistWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: "WatchlistWidget",
            intent: ConfigureWatchlistIntent.self,
            provider: WatchlistProvider()
        ) { entry in
            WatchlistWidgetView(entry: entry)
        }
        .configurationDisplayName("Currency Watchlist")
        .description("Compare up to six currencies against a base currency.")
        .supportedFamilies([.systemMedium, .systemLarge])
    }
}

private struct WatchlistWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: WatchlistEntry

    private var base: String { (entry.configuration.baseCurrency ?? .usd).code }
    private var targets: [CurrencyEntity] {
        Array(
            (entry.configuration.targetCurrencies ?? CurrencyEntity.watchlistDefaults)
                .prefix(family == .systemLarge ? 6 : 3)
        )
    }

    var body: some View {
        VStack(alignment: .leading, spacing: family == .systemLarge ? 7 : 5) {
            HStack {
                Text("1 \(base)")
                    .font(.headline.weight(.bold))
                Spacer()
                Text("WATCHLIST")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(.secondary)
                    .tracking(0.8)
                ScanShortcutButton()
            }
            ForEach(targets) { target in
                watchlistRow(target)
                if family == .systemLarge && target.id != targets.last?.id {
                    Divider().opacity(0.5)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(10)
        .containerBackground(for: .widget) {
            Color(.systemBackground)
        }
    }

    @ViewBuilder
    private func watchlistRow(_ target: CurrencyEntity) -> some View {
        let values = entry.snapshot.history(from: base, to: target.code, range: .sevenDays)
        let change = percentageChange(values)

        HStack(spacing: 7) {
            Text(target.code)
                .font(.system(size: 12, weight: .bold))
                .frame(width: 38, alignment: .leading)
            if family == .systemLarge {
                SparklineChartView(values: values, showsArea: false)
                    .frame(width: 48, height: 22)
            }
            Spacer(minLength: 2)
            Text(entry.snapshot.rate(from: base, to: target.code).map(formatRate) ?? "—")
                .font(.system(size: 12, weight: .semibold, design: .rounded))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(change.map { String(format: "%+.2f%%", $0) } ?? "—")
                .font(.system(size: 10, weight: .semibold))
                .foregroundStyle(changeColor(change))
                .frame(width: 54, alignment: .trailing)
        }
    }

    private func percentageChange(_ values: [Double]) -> Double? {
        guard let first = values.first, let last = values.last, first != 0 else {
            return nil
        }
        return ((last - first) / first) * 100
    }

    private func changeColor(_ change: Double?) -> Color {
        guard let change else { return .secondary }
        return change >= 0
            ? Color(red: 22.0 / 255.0, green: 163.0 / 255.0, blue: 74.0 / 255.0)
            : Color(red: 220.0 / 255.0, green: 38.0 / 255.0, blue: 38.0 / 255.0)
    }

    private func formatRate(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(value >= 100 ? 2 : 4)))
    }
}
