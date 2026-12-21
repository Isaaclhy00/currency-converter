import Foundation

struct WidgetRatesSnapshot: Codable {
    var updatedAt: String?
    var defaultFrom: String?
    var defaultTo: String?
    var pinnedCurrencies: [String]
    var ratesByBase: [String: [String: Double]]
    var history7D: [String: [Double]]
    var history30D: [String: [Double]]

    static let empty = WidgetRatesSnapshot(
        updatedAt: nil,
        defaultFrom: "USD",
        defaultTo: "SGD",
        pinnedCurrencies: ["EUR", "GBP", "JPY", "SGD", "AUD", "CAD"],
        ratesByBase: [:],
        history7D: [:],
        history30D: [:]
    )

    enum CodingKeys: String, CodingKey {
        case updatedAt
        case defaultFrom
        case defaultTo
        case pinnedCurrencies
        case ratesByBase
        case history7D
        case history30D
    }

    init(
        updatedAt: String?,
        defaultFrom: String?,
        defaultTo: String?,
        pinnedCurrencies: [String],
        ratesByBase: [String: [String: Double]],
        history7D: [String: [Double]],
        history30D: [String: [Double]]
    ) {
        self.updatedAt = updatedAt
        self.defaultFrom = defaultFrom
        self.defaultTo = defaultTo
        self.pinnedCurrencies = pinnedCurrencies
        self.ratesByBase = ratesByBase
        self.history7D = history7D
        self.history30D = history30D
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        updatedAt = try container.decodeIfPresent(String.self, forKey: .updatedAt)
        defaultFrom = try container.decodeIfPresent(String.self, forKey: .defaultFrom) ?? "USD"
        defaultTo = try container.decodeIfPresent(String.self, forKey: .defaultTo) ?? "SGD"
        pinnedCurrencies = try container.decodeIfPresent([String].self, forKey: .pinnedCurrencies)
            ?? WidgetRatesSnapshot.empty.pinnedCurrencies
        ratesByBase = try container.decodeIfPresent([String: [String: Double]].self, forKey: .ratesByBase) ?? [:]
        history7D = try container.decodeIfPresent([String: [Double]].self, forKey: .history7D) ?? [:]
        history30D = try container.decodeIfPresent([String: [Double]].self, forKey: .history30D) ?? [:]
    }

    func rate(from base: String, to quote: String) -> Double? {
        if base == quote {
            return 1
        }
        if let direct = ratesByBase[base]?[quote] {
            return direct
        }
        guard
            let baseInUSD = ratesByBase["USD"]?[base],
            let quoteInUSD = ratesByBase["USD"]?[quote],
            baseInUSD > 0
        else {
            return nil
        }
        return quoteInUSD / baseInUSD
    }

    func history(from base: String, to quote: String, range: ChartRangeEnum) -> [Double] {
        let key = "\(base)_\(quote)"
        return range == .sevenDays ? history7D[key] ?? [] : history30D[key] ?? []
    }
}

private struct FrankfurterRate: Decodable {
    let base: String
    let quote: String
    let date: String
    let rate: Double
}

enum WidgetDataStore {
    static let appGroup = "group.com.trex.currencyconverter"
    static let snapshotKey = "widget_rates_snapshot"

    static func read() -> WidgetRatesSnapshot {
        guard
            let serialized = UserDefaults(suiteName: appGroup)?.string(forKey: snapshotKey),
            let data = serialized.data(using: .utf8),
            let snapshot = try? JSONDecoder().decode(WidgetRatesSnapshot.self, from: data)
        else {
            return .empty
        }
        return snapshot
    }

    static func write(_ snapshot: WidgetRatesSnapshot) {
        guard
            let defaults = UserDefaults(suiteName: appGroup),
            let data = try? JSONEncoder().encode(snapshot),
            let serialized = String(data: data, encoding: .utf8)
        else {
            return
        }
        defaults.set(serialized, forKey: snapshotKey)
    }

    static func refresh(
        base: String,
        quotes: [String],
        range: ChartRangeEnum?
    ) async -> WidgetRatesSnapshot {
        var snapshot = read()
        let isStale = snapshotAge(snapshot) > 60 * 60
        let requestedQuotes = Array(Set(quotes.map { $0.uppercased() })).filter { $0 != base }
        let missingRates = requestedQuotes.contains { snapshot.rate(from: base, to: $0) == nil }

        if isStale || missingRates {
            do {
                var rates = try await fetchRates(base: base, quotes: requestedQuotes)
                rates[base] = 1
                snapshot.ratesByBase[base] = rates
                snapshot.updatedAt = ISO8601DateFormatter().string(from: Date())
                write(snapshot)
            } catch {
                print("T-REX widget rate refresh failed: \(error)")
            }
        }

        if let range {
            let history = range == .sevenDays ? snapshot.history7D : snapshot.history30D
            let missingHistory = requestedQuotes.contains {
                history["\(base)_\($0)"]?.isEmpty ?? true
            }
            if isStale || missingHistory {
                do {
                    for quote in requestedQuotes {
                        let values = try await fetchHistory(
                            base: base,
                            quote: quote,
                            range: range
                        )
                        let key = "\(base)_\(quote)"
                        if range == .sevenDays {
                            snapshot.history7D[key] = values
                        } else {
                            snapshot.history30D[key] = values
                        }
                    }
                    snapshot.updatedAt = ISO8601DateFormatter().string(from: Date())
                    write(snapshot)
                } catch {
                    print("T-REX widget history refresh failed: \(error)")
                }
            }
        }

        return snapshot
    }

    private static func snapshotAge(_ snapshot: WidgetRatesSnapshot) -> TimeInterval {
        guard let updatedAt = snapshot.updatedAt else {
            return .infinity
        }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let date = formatter.date(from: updatedAt) ?? ISO8601DateFormatter().date(from: updatedAt)
        return date.map { Date().timeIntervalSince($0) } ?? .infinity
    }

    private static func fetchRates(base: String, quotes: [String]) async throws -> [String: Double] {
        guard !quotes.isEmpty else {
            return [base: 1]
        }
        var components = URLComponents(string: "https://api.frankfurter.dev/v2/rates")
        components?.queryItems = [
            URLQueryItem(name: "base", value: base),
            URLQueryItem(name: "quotes", value: quotes.joined(separator: ",")),
        ]
        guard let url = components?.url else {
            throw URLError(.badURL)
        }

        let (data, response) = try await URLSession.shared.data(from: url)
        guard let response = response as? HTTPURLResponse, (200..<300).contains(response.statusCode) else {
            throw URLError(.badServerResponse)
        }
        let rows = try JSONDecoder().decode([FrankfurterRate].self, from: data)
        return Dictionary(
            rows.filter { $0.base == base }.map { ($0.quote, $0.rate) },
            uniquingKeysWith: { _, latest in latest }
        )
    }

    private static func fetchHistory(
        base: String,
        quote: String,
        range: ChartRangeEnum
    ) async throws -> [Double] {
        if base == quote {
            return Array(repeating: 1, count: range == .sevenDays ? 7 : 30)
        }

        let calendar = Calendar(identifier: .gregorian)
        let days = range == .sevenDays ? 7 : 30
        guard let start = calendar.date(byAdding: .day, value: -(days - 1), to: Date()) else {
            throw URLError(.badURL)
        }
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "yyyy-MM-dd"

        var components = URLComponents(string: "https://api.frankfurter.dev/v2/rates")
        components?.queryItems = [
            URLQueryItem(name: "from", value: formatter.string(from: start)),
            URLQueryItem(name: "to", value: formatter.string(from: Date())),
            URLQueryItem(name: "base", value: base),
            URLQueryItem(name: "quotes", value: quote),
        ]
        guard let url = components?.url else {
            throw URLError(.badURL)
        }

        let (data, response) = try await URLSession.shared.data(from: url)
        guard let response = response as? HTTPURLResponse, (200..<300).contains(response.statusCode) else {
            throw URLError(.badServerResponse)
        }
        let rows = try JSONDecoder().decode([FrankfurterRate].self, from: data)
        return rows
            .filter { $0.base == base && $0.quote == quote }
            .sorted { $0.date < $1.date }
            .map(\.rate)
    }
}
