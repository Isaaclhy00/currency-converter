import AppIntents

struct CurrencyEntity: AppEntity, Identifiable {
    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "Currency")
    static var defaultQuery = CurrencyEntityQuery()

    let code: String
    let country: String
    var id: String { code }

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(code)", subtitle: "\(country)")
    }

    init(code: String, country: String) {
        self.code = code
        self.country = country
    }

    static let supported: [CurrencyEntity] = [
        .init(code: "USD", country: "United States Dollar"),
        .init(code: "EUR", country: "Euro"),
        .init(code: "GBP", country: "British Pound"),
        .init(code: "JPY", country: "Japanese Yen"),
        .init(code: "SGD", country: "Singapore Dollar"),
        .init(code: "AUD", country: "Australian Dollar"),
        .init(code: "CAD", country: "Canadian Dollar"),
        .init(code: "CHF", country: "Swiss Franc"),
        .init(code: "CNY", country: "Chinese Yuan"),
        .init(code: "HKD", country: "Hong Kong Dollar"),
        .init(code: "KRW", country: "South Korean Won"),
        .init(code: "MYR", country: "Malaysian Ringgit"),
        .init(code: "THB", country: "Thai Baht"),
        .init(code: "INR", country: "Indian Rupee"),
        .init(code: "NZD", country: "New Zealand Dollar"),
        .init(code: "SEK", country: "Swedish Krona"),
        .init(code: "NOK", country: "Norwegian Krone"),
        .init(code: "MXN", country: "Mexican Peso"),
        .init(code: "BRL", country: "Brazilian Real"),
        .init(code: "ZAR", country: "South African Rand"),
    ]

    static var usd: CurrencyEntity { supported[0] }
    static var sgd: CurrencyEntity { supported[4] }
    static func currency(code: String?) -> CurrencyEntity? {
        guard let code else { return nil }
        return supported.first { $0.code == code }
    }

    static var watchlistDefaults: [CurrencyEntity] {
        ["EUR", "GBP", "JPY", "SGD", "AUD", "CAD"].compactMap { code in
            supported.first { $0.code == code }
        }
    }
}

struct CurrencyEntityQuery: EntityStringQuery {
    func entities(for identifiers: [String]) async throws -> [CurrencyEntity] {
        CurrencyEntity.supported.filter { identifiers.contains($0.code) }
    }

    func suggestedEntities() async throws -> [CurrencyEntity] {
        CurrencyEntity.supported
    }

    func entities(matching string: String) async throws -> [CurrencyEntity] {
        let query = string.localizedLowercase
        return CurrencyEntity.supported.filter {
            $0.code.localizedLowercase.contains(query) ||
                $0.country.localizedLowercase.contains(query)
        }
    }
}

enum ChartRangeEnum: String, AppEnum {
    case sevenDays = "7D"
    case thirtyDays = "30D"

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "Chart range")
    static var caseDisplayRepresentations: [ChartRangeEnum: DisplayRepresentation] = [
        .sevenDays: "7 days",
        .thirtyDays: "30 days",
    ]
}

struct SelectCurrencyPairIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Currency Pair"
    static var description = IntentDescription("Choose a currency pair and trend range.")

    @Parameter(title: "From currency")
    var fromCurrency: CurrencyEntity?

    @Parameter(title: "To currency")
    var toCurrency: CurrencyEntity?

    @Parameter(title: "Chart range", default: .sevenDays)
    var chartRange: ChartRangeEnum

    @Parameter(title: "Preset amount", default: 100)
    var presetAmount: Int

    init() {
        let snapshot = WidgetDataStore.read()
        fromCurrency = CurrencyEntity.currency(code: snapshot.defaultFrom) ?? .usd
        toCurrency = CurrencyEntity.currency(code: snapshot.defaultTo) ?? .sgd
        chartRange = .sevenDays
        presetAmount = 100
    }
}

struct ConfigureWatchlistIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Currency Watchlist"
    static var description = IntentDescription("Choose a base currency and up to six currencies to compare.")

    @Parameter(title: "Base currency")
    var baseCurrency: CurrencyEntity?

    @Parameter(title: "Target currencies")
    var targetCurrencies: [CurrencyEntity]?

    init() {
        let snapshot = WidgetDataStore.read()
        baseCurrency = CurrencyEntity.currency(code: snapshot.defaultFrom) ?? .usd
        let configuredTargets = snapshot.pinnedCurrencies.compactMap {
            CurrencyEntity.currency(code: $0)
        }
        targetCurrencies = configuredTargets.isEmpty
            ? CurrencyEntity.watchlistDefaults
            : Array(configuredTargets.prefix(6))
    }
}
