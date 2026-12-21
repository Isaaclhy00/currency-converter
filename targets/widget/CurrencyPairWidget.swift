import SwiftUI
import WidgetKit
import AppIntents

struct CurrencyPairEntry: TimelineEntry {
    let date: Date
    let configuration: SelectCurrencyPairIntent
    let snapshot: WidgetRatesSnapshot
}

struct CurrencyPairProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> CurrencyPairEntry {
        CurrencyPairEntry(
            date: Date(),
            configuration: SelectCurrencyPairIntent(),
            snapshot: .empty
        )
    }

    func snapshot(for configuration: SelectCurrencyPairIntent, in context: Context) async -> CurrencyPairEntry {
        let from = configuration.fromCurrency ?? CurrencyEntity.usd
        let to = configuration.toCurrency ?? CurrencyEntity.sgd
        let snapshot = await WidgetDataStore.refresh(
            base: from.code,
            quotes: [to.code],
            range: configuration.chartRange
        )
        return CurrencyPairEntry(date: Date(), configuration: configuration, snapshot: snapshot)
    }

    func timeline(for configuration: SelectCurrencyPairIntent, in context: Context) async -> Timeline<CurrencyPairEntry> {
        let from = configuration.fromCurrency ?? CurrencyEntity.usd
        let to = configuration.toCurrency ?? CurrencyEntity.sgd
        let snapshot = await WidgetDataStore.refresh(
            base: from.code,
            quotes: [to.code],
            range: configuration.chartRange
        )
        let entry = CurrencyPairEntry(date: Date(), configuration: configuration, snapshot: snapshot)
        return Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(60 * 60)))
    }
}

struct CurrencyPairWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: "CurrencyPairWidget",
            intent: SelectCurrencyPairIntent.self,
            provider: CurrencyPairProvider()
        ) { entry in
            CurrencyPairWidgetView(entry: entry)
        }
        .configurationDisplayName("Currency Pair")
        .description("Track a currency pair and its recent trend.")
        .supportedFamilies([
            .systemSmall,
            .systemMedium,
            .accessoryRectangular,
            .accessoryInline,
        ])
    }
}

private struct CurrencyPairWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: CurrencyPairEntry

    private var from: String { (entry.configuration.fromCurrency ?? .usd).code }
    private var to: String { (entry.configuration.toCurrency ?? .sgd).code }
    private var range: ChartRangeEnum { entry.configuration.chartRange }
    private var values: [Double] { entry.snapshot.history(from: from, to: to, range: range) }
    private var rate: Double? { entry.snapshot.rate(from: from, to: to) }

    private var changePercent: Double? {
        guard let first = values.first, let last = values.last, first != 0 else {
            return nil
        }
        return ((last - first) / first) * 100
    }

    var body: some View {
        Group {
            switch family {
            case .systemMedium:
                mediumView
            case .accessoryRectangular:
                rectangularView
            case .accessoryInline:
                inlineView
            default:
                smallView
            }
        }
        .containerBackground(for: .widget) {
            if family == .accessoryInline || family == .accessoryRectangular {
                Color.clear
            } else {
                Color(.systemBackground)
            }
        }
        .widgetURL(widgetURL)
    }

    private var smallView: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .center, spacing: 4) {
                Text("\(from) / \(to)")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Spacer(minLength: 0)
                ScanShortcutButton()
            }
            Text(rate.map(formatRate) ?? "—")
                .font(.system(size: 25, weight: .bold, design: .rounded))
                .minimumScaleFactor(0.7)
                .lineLimit(1)
            trendLabel
            SparklineChartView(values: values)
                .frame(height: 34)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding(4)
    }

    private var mediumView: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 5) {
                HStack(alignment: .center, spacing: 4) {
                    Text("\(from) / \(to)")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    ScanShortcutButton()
                }
                Text(rate.map(formatRate) ?? "—")
                    .font(.system(size: 24, weight: .bold, design: .rounded))
                    .minimumScaleFactor(0.65)
                    .lineLimit(1)
                trendLabel
                let presets = Array(Set([10, 50, max(1, entry.configuration.presetAmount)])).sorted()
                ForEach(presets, id: \.self) { amount in
                    Text("\(amount) \(from) = \(converted(amount)) \(to)")
                        .font(.system(size: 9, weight: .medium))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            VStack(spacing: 6) {
                SparklineChartView(values: values)
                    .frame(maxWidth: .infinity)
                    .frame(height: 68)
                HStack {
                    statisticLabel(title: "Low", value: values.min())
                    Spacer(minLength: 4)
                    statisticLabel(title: "High", value: values.max())
                }
            }
            .frame(maxWidth: .infinity)
        }
        .padding(6)
    }

    private var rectangularView: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text("\(from) → \(to)")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(rate.map(formatRate) ?? "—")
                    .font(.headline.weight(.bold))
                    .minimumScaleFactor(0.7)
                    .lineLimit(1)
                    .widgetAccentable()
                Spacer(minLength: 2)
                trendLabel
            }
        }
    }

    private var inlineView: some View {
        Text("\(from)/\(to) \(rate.map(formatRate) ?? "—") (\(signedChange))")
    }

    private var trendLabel: some View {
        Text("\(range.rawValue) \(signedChange)")
            .font(.caption2.weight(.semibold))
            .foregroundStyle(trendColor)
            .lineLimit(1)
    }

    private var signedChange: String {
        guard let changePercent else { return "—" }
        return String(format: "%+.2f%%", changePercent)
    }

    private var trendColor: Color {
        guard let changePercent else { return .secondary }
        return changePercent >= 0
            ? Color(red: 22.0 / 255.0, green: 163.0 / 255.0, blue: 74.0 / 255.0)
            : Color(red: 220.0 / 255.0, green: 38.0 / 255.0, blue: 38.0 / 255.0)
    }

    private func converted(_ amount: Int) -> String {
        guard let rate else { return "—" }
        return formatRate(Double(amount) * rate)
    }

    private func statisticLabel(title: String, value: Double?) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(title)
                .font(.system(size: 8))
                .foregroundStyle(.secondary)
            Text(value.map(formatRate) ?? "—")
                .font(.system(size: 9, weight: .semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
    }

    private func formatRate(_ value: Double) -> String {
        value.formatted(
            .number.precision(.fractionLength(value >= 100 ? 2 : 4))
        )
    }

    private var widgetURL: URL? {
        var components = URLComponents()
        components.scheme = "trex"
        components.host = "convert"
        components.queryItems = [
            URLQueryItem(name: "from", value: from),
            URLQueryItem(name: "to", value: to),
        ]
        return components.url
    }
}
