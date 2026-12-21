import SwiftUI

struct SparklineChartView: View {
    let values: [Double]
    var showsArea = true
    var lineColor: Color = Color(
        red: 82.0 / 255.0,
        green: 101.0 / 255.0,
        blue: 232.0 / 255.0
    )

    var body: some View {
        GeometryReader { geometry in
            let line = path(in: geometry.size)
            ZStack {
                if showsArea, values.count > 1 {
                    line
                        .addArea(to: geometry.size.height)
                        .fill(
                            LinearGradient(
                                colors: [lineColor.opacity(0.28), lineColor.opacity(0.02)],
                                startPoint: .top,
                                endPoint: .bottom
                            )
                        )
                }
                line
                    .stroke(lineColor, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            }
        }
        .accessibilityHidden(true)
    }

    private func path(in size: CGSize) -> Path {
        guard values.count > 1, size.width > 0, size.height > 0 else {
            return Path()
        }
        let minimum = values.min() ?? 0
        let maximum = values.max() ?? 0
        let spread = max(maximum - minimum, max(abs(minimum) * 0.01, 0.000001))

        return Path { path in
            for (index, value) in values.enumerated() {
                let x = CGFloat(index) / CGFloat(values.count - 1) * size.width
                let y = size.height - CGFloat((value - minimum) / spread) * size.height
                let point = CGPoint(x: x, y: y)
                if index == 0 {
                    path.move(to: point)
                } else {
                    path.addLine(to: point)
                }
            }
        }
    }
}

private extension Path {
    func addArea(to height: CGFloat) -> Path {
        var area = self
        area.addLine(to: CGPoint(x: boundingRect.maxX, y: height))
        area.addLine(to: CGPoint(x: boundingRect.minX, y: height))
        area.closeSubpath()
        return area
    }
}
