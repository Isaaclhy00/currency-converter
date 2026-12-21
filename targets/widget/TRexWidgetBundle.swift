import SwiftUI
import WidgetKit

@main
struct TRexWidgetBundle: WidgetBundle {
    var body: some Widget {
        CurrencyPairWidget()
        WatchlistWidget()
    }
}
